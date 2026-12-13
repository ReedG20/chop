import { EPSILON, formatSeconds } from "./numbers"
import {
  furthestClipEnd,
  inlineZIndex,
  rootTracksClips,
  withInlineZIndex,
  scanComposition,
  type ElementSpan,
  type Scan,
  type ScannedElement,
} from "./parse"
import type {
  Clip,
  Composition,
  EditFailure,
  EditOp,
  EditResult,
  ParseOptions,
} from "./types"

/**
 * Edits are spliced into the source text at the offsets parse5 reports, so a
 * drag on the timeline changes a few attribute values and nothing else. The
 * file is never reserialized: formatting, comments and the agent's own code
 * survive byte for byte, which keeps diffs small enough for the agent to read
 * what the user did.
 */

interface TextEdit {
  start: number
  end: number
  text: string
}

/** The shortest clip Chop will create. One frame at 30 fps. */
export const MIN_CLIP_SECONDS = 1 / 30

const SPLITTABLE = new Set<Clip["kind"]>(["video", "audio", "image"])

/**
 * Only plain media can be cut or copied by rewriting attributes. An animated
 * element is driven by script that addresses it by id, so a copy would come
 * out unanimated; that kind of cut is a job for the agent.
 */
export function canSplit(clip: Clip): boolean {
  return clip.editable && SPLITTABLE.has(clip.kind)
}

export function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
}

function applyEdits(html: string, edits: TextEdit[]): string {
  const ordered = [...edits].sort((a, b) => b.start - a.start || b.end - a.end)
  let out = html
  let floor = Infinity
  for (const edit of ordered) {
    // Overlapping edits would corrupt the file; the later one wins and the
    // earlier is dropped. Callers build edits so this does not happen.
    if (edit.end > floor) continue
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end)
    floor = edit.start
  }
  return out
}

/** Edits that set (string) or remove (null) attributes on one opening tag. */
function attributeEdits(
  html: string,
  element: ScannedElement,
  changes: Record<string, string | null>
): TextEdit[] {
  const { span, node } = element
  const edits: TextEdit[] = []
  let appended = ""
  for (const [name, value] of Object.entries(changes)) {
    const at = span.attrs[name]
    if (at) {
      if (value === null) {
        let start = at.start
        while (start > span.startTagStart && /\s/.test(html[start - 1]!)) start--
        edits.push({ start, end: at.end, text: "" })
      } else {
        edits.push({
          start: at.start,
          end: at.end,
          text: `${name}="${escapeAttribute(value)}"`,
        })
      }
    } else if (value !== null) {
      appended += ` ${name}="${escapeAttribute(value)}"`
    }
  }
  if (appended) {
    const ends = Object.values(span.attrs).map((at) => at.end)
    const anchor = ends.length
      ? Math.max(...ends)
      : span.startTagStart + 1 + node.tagName.length
    edits.push({ start: anchor, end: anchor, text: appended })
  }
  return edits
}

/** The whitespace before `offset` when nothing else precedes it on its line. */
function lineIndentBefore(html: string, offset: number): string | null {
  let i = offset
  while (i > 0 && (html[i - 1] === " " || html[i - 1] === "\t")) i--
  if (i === 0 || html[i - 1] === "\n") return html.slice(i, offset)
  return null
}

/** Widens an element's span to its whole line when it has the line to itself. */
function removalRange(html: string, span: ElementSpan): TextEdit {
  const indent = lineIndentBefore(html, span.start)
  let end = span.end
  while (end < html.length && (html[end] === " " || html[end] === "\t")) end++
  const lineEnds =
    end >= html.length || html[end] === "\n" || html.startsWith("\r\n", end)
  if (indent !== null && lineEnds) {
    if (html.startsWith("\r\n", end)) end += 2
    else if (html[end] === "\n") end += 1
    return { start: span.start - indent.length, end, text: "" }
  }
  return { start: span.start, end: span.end, text: "" }
}

function elementSource(
  html: string,
  element: ScannedElement,
  changes: Record<string, string | null>
): string {
  const { span } = element
  const local = attributeEdits(html, element, changes).map((edit) => ({
    start: edit.start - span.start,
    end: edit.end - span.start,
    text: edit.text,
  }))
  return applyEdits(html.slice(span.start, span.end), local)
}

function insertAfter(html: string, span: ElementSpan, source: string): TextEdit {
  const indent = lineIndentBefore(html, span.start)
  return {
    start: span.end,
    end: span.end,
    text: indent === null ? source : `\n${indent}${source}`,
  }
}

function collectIds(html: string): Set<string> {
  const ids = new Set<string>()
  for (const match of html.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const id = (match[1] ?? match[2] ?? "").trim()
    if (id) ids.add(id)
  }
  return ids
}

/** A fresh id based on `base`, counting up from 2 when it is taken. */
export function uniqueId(taken: Iterable<string>, base: string): string {
  const used = taken instanceof Set ? (taken as Set<string>) : new Set(taken)
  let stem = base
    .replace(/[^\w-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
  if (!stem || !/^[a-z_]/i.test(stem)) stem = `clip-${stem}`.replace(/-$/, "")
  if (!used.has(stem)) return stem
  const root = stem.replace(/-\d+$/, "")
  for (let n = 2; ; n++) {
    const candidate = `${root}-${n}`
    if (!used.has(candidate)) return candidate
  }
}

function find(scan: Scan, id: string): { clip: Clip; element: ScannedElement } | null {
  const index = scan.composition.clips.findIndex(
    (clip) => clip.editable && clip.id === id
  )
  if (index < 0) return null
  return { clip: scan.composition.clips[index]!, element: scan.elements[index]! }
}

function inPointAttribute(element: ScannedElement): string {
  const { attrs } = element.span
  return attrs["data-playback-start"] && !attrs["data-media-start"]
    ? "data-playback-start"
    : "data-media-start"
}

function timingChanges(
  element: ScannedElement,
  values: {
    start?: number
    duration?: number
    track?: number
    mediaStart?: number
    volume?: number
    playbackRate?: number
  }
): Record<string, string | null> {
  const changes: Record<string, string | null> = {}
  if (values.start !== undefined) changes["data-start"] = formatSeconds(values.start)
  if (values.duration !== undefined) {
    changes["data-duration"] = formatSeconds(values.duration)
    // data-end is legacy and would disagree with the duration just written.
    if (element.span.attrs["data-end"]) changes["data-end"] = null
  }
  if (values.track !== undefined) {
    changes["data-track-index"] = String(Math.max(0, Math.round(values.track)))
  }
  if (values.mediaStart !== undefined) {
    const name = inPointAttribute(element)
    const value = Math.max(0, values.mediaStart)
    if (value > EPSILON || element.span.attrs[name]) {
      changes[name] = formatSeconds(value)
    }
  }
  if (values.volume !== undefined) {
    changes["data-volume"] = formatSeconds(Math.max(0, values.volume))
  }
  if (values.playbackRate !== undefined) {
    changes["data-playback-rate"] = formatSeconds(values.playbackRate)
  }
  return changes
}

type OpOutcome = { edits: TextEdit[]; created?: string } | { error: string }

function planOp(scan: Scan, op: EditOp, takenIds: Set<string>): OpOutcome {
  const { html } = scan
  switch (op.type) {
    case "set": {
      const found = find(scan, op.id)
      if (!found) return { error: `No editable clip has id "${op.id}".` }
      if (op.start !== undefined && !(op.start >= 0)) {
        return { error: "A clip can't start before 0." }
      }
      if (op.duration !== undefined && !(op.duration > 0)) {
        return { error: "A clip needs a duration above 0." }
      }
      if (op.playbackRate !== undefined && !(op.playbackRate > 0)) {
        return { error: "Playback rate must be above 0." }
      }
      const changes = timingChanges(found.element, op)
      if (op.zIndex !== undefined) {
        if (!Number.isFinite(op.zIndex)) return { error: "A layer position has to be a number." }
        const style = found.element.node.attrs.find((a) => a.name === "style")?.value ?? ""
        changes.style = withInlineZIndex(style, op.zIndex)
      }
      return { edits: attributeEdits(html, found.element, changes) }
    }

    case "delete": {
      const spans: ElementSpan[] = []
      for (const id of op.ids) {
        const found = find(scan, id)
        if (found) spans.push(found.element.span)
      }
      if (spans.length === 0) return { error: "None of those clips exist any more." }
      // A clip nested inside another one being removed goes with its parent.
      const outer = spans.filter(
        (span) =>
          !spans.some(
            (other) => other !== span && other.start <= span.start && other.end >= span.end
          )
      )
      return { edits: outer.map((span) => removalRange(html, span)) }
    }

    case "split": {
      const found = find(scan, op.id)
      if (!found) return { error: `No editable clip has id "${op.id}".` }
      const { clip, element } = found
      if (!canSplit(clip)) {
        return {
          error:
            "Only video, audio and image clips can be split here. Ask Chop to cut an animated element.",
        }
      }
      if (
        op.at <= clip.start + MIN_CLIP_SECONDS - EPSILON ||
        op.at >= clip.end - MIN_CLIP_SECONDS + EPSILON
      ) {
        return { error: "The playhead is too close to the edge of that clip to split it." }
      }
      const leftDuration = op.at - clip.start
      const newId = uniqueId(takenIds, clip.id)
      const rightChanges = timingChanges(element, {
        start: op.at,
        duration: clip.end - op.at,
        ...(clip.kind === "image"
          ? {}
          : { mediaStart: clip.mediaStart + leftDuration * clip.playbackRate }),
      })
      const right = elementSource(html, element, { id: newId, ...rightChanges })
      return {
        created: newId,
        edits: [
          ...attributeEdits(html, element, timingChanges(element, { duration: leftDuration })),
          insertAfter(html, element.span, right),
        ],
      }
    }

    case "duplicate": {
      const found = find(scan, op.id)
      if (!found) return { error: `No editable clip has id "${op.id}".` }
      const { clip, element } = found
      if (!canSplit(clip)) {
        return {
          error:
            "Only video, audio and image clips can be duplicated here. Ask Chop to copy an animated element.",
        }
      }
      const newId = uniqueId(takenIds, clip.id)
      const copy = elementSource(html, element, {
        id: newId,
        ...timingChanges(element, {
          start: Math.max(0, op.start),
          track: op.track,
          // Writes the length down when the original left it implied.
          ...(clip.durationImplicit ? { duration: clip.duration } : {}),
        }),
      })
      return { created: newId, edits: [insertAfter(html, element.span, copy)] }
    }

    case "insert": {
      const root = scan.root
      if (!root || root.span.endTagStart === null) {
        return { error: "This composition has no root element to add a clip to." }
      }
      const source = op.html.trim()
      const id = /\sid\s*=\s*"([^"]+)"/.exec(source)?.[1]
      const at = root.span.endTagStart
      const closingIndent = lineIndentBefore(html, at)
      if (closingIndent === null) {
        return { created: id, edits: [{ start: at, end: at, text: source }] }
      }
      const last = scan.elements.at(-1)
      const siblingIndent = last ? lineIndentBefore(html, last.span.start) : null
      const indent = siblingIndent ?? `${closingIndent}  `
      const lineStart = at - closingIndent.length
      return {
        created: id,
        edits: [{ start: lineStart, end: lineStart, text: `${indent}${source}\n` }],
      }
    }

    case "setRootDuration": {
      if (!scan.root) return { error: "This composition has no root element." }
      if (!(op.duration > 0)) return { error: "The composition needs a length above 0." }
      return {
        edits: attributeEdits(html, scan.root, {
          "data-duration": formatSeconds(op.duration),
        }),
      }
    }
  }
}

/**
 * Applies edits to composition source and returns the new source.
 *
 * Ops run in order, each against the result of the one before, so a later op
 * may address a clip an earlier one created. An op that can't apply is
 * reported in `failures` and skipped; the others still land.
 *
 * The root's `data-duration` follows the clips: it grows when a clip runs past
 * it, and shrinks only if it was already sitting exactly on the last clip's
 * end, so a length the author set on purpose is left alone.
 */
export function applyOps(
  html: string,
  ops: EditOp[],
  options: ParseOptions = {}
): EditResult {
  const before = scanComposition(html, options)
  const tracked = rootTracksClips(before.composition)
  const failures: EditFailure[] = []
  const createdIds: string[] = []
  const takenIds = collectIds(html)

  let scan = before
  let setsRootDuration = false
  for (const op of ops) {
    const outcome = planOp(scan, op, takenIds)
    if ("error" in outcome) {
      failures.push({ op, reason: outcome.error })
      continue
    }
    if (op.type === "setRootDuration") setsRootDuration = true
    if (outcome.created) {
      createdIds.push(outcome.created)
      takenIds.add(outcome.created)
    }
    if (outcome.edits.length === 0) continue
    scan = scanComposition(applyEdits(scan.html, outcome.edits), options)
  }

  if (!setsRootDuration && scan.root && scan.composition.clips.length > 0) {
    const root = scan.composition.root!
    const furthest = furthestClipEnd(scan.composition)
    const follows = tracked && Math.abs(root.duration - furthest) > EPSILON
    const overruns = furthest > root.duration + EPSILON
    if (!root.durationImplicit && (follows || overruns)) {
      const edits = attributeEdits(scan.html, scan.root, {
        "data-duration": formatSeconds(furthest),
      })
      scan = scanComposition(applyEdits(scan.html, edits), options)
    }
  }

  return {
    html: scan.html,
    composition: scan.composition,
    createdIds,
    failures,
    changed: scan.html !== html,
  }
}

export interface NewClip {
  kind: "video" | "audio" | "image"
  id: string
  /** Path as it should appear in `src`, relative to the composition file. */
  src: string
  start: number
  duration: number
  track: number
  /** Video only: whether the file carries an audio stream. */
  hasAudio?: boolean
  /** Seconds into the source to begin at. */
  mediaStart?: number
  /** Stacking order for visuals. Omit to leave it to document order. */
  zIndex?: number
}

/** Source for a new media clip, in the shape HyperFrames' linter expects. */
export function buildClipHtml(clip: NewClip): string {
  const timing = [
    `data-start="${formatSeconds(clip.start)}"`,
    `data-duration="${formatSeconds(clip.duration)}"`,
    `data-track-index="${Math.max(0, Math.round(clip.track))}"`,
    ...(clip.mediaStart && clip.mediaStart > EPSILON
      ? [`data-media-start="${formatSeconds(clip.mediaStart)}"`]
      : []),
  ].join(" ")
  const head = `id="${escapeAttribute(clip.id)}" class="clip" src="${escapeAttribute(clip.src)}" ${timing}`
  if (clip.kind === "audio") {
    return `<audio ${head} data-volume="1"></audio>`
  }
  const style = [
    "position:absolute",
    "left:0",
    "top:0",
    "width:100%",
    "height:100%",
    "object-fit:contain",
    ...(clip.zIndex === undefined ? [] : [`z-index:${clip.zIndex}`]),
  ].join("; ")
  if (clip.kind === "image") {
    return `<img ${head} alt="" style="${style}" />`
  }
  const audio = clip.hasAudio ? `data-has-audio="true"` : "muted"
  return `<video ${head} ${audio} playsinline style="${style}"></video>`
}

/** One above the highest inline z-index among the composition's clips. */
export function nextZIndex(html: string, options: ParseOptions = {}): number {
  const scan = scanComposition(html, options)
  let max = 0
  for (const element of scan.elements) {
    const style = element.node.attrs.find((a) => a.name === "style")?.value ?? ""
    const z = inlineZIndex(style)
    if (z !== null) max = Math.max(max, z)
  }
  return max + 1
}

export type { Composition }
