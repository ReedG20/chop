import { parse, type DefaultTreeAdapterTypes as T } from "parse5"

import { EPSILON, parseNumber, roundSeconds } from "./numbers"
import type {
  Clip,
  ClipKind,
  Composition,
  CompositionIssue,
  CompositionRoot,
  ParseOptions,
} from "./types"

/** Where an element sits in the source text. Offsets are UTF-16 code units. */
export interface ElementSpan {
  start: number
  end: number
  startTagStart: number
  startTagEnd: number
  /** Null for void and self-closed elements. */
  endTagStart: number | null
  attrs: Record<string, { start: number; end: number }>
}

export interface ScannedElement {
  node: T.Element
  span: ElementSpan
}

export interface Scan {
  html: string
  root: ScannedElement | null
  /** Timed elements in document order, parallel to `composition.clips`. */
  elements: ScannedElement[]
  composition: Composition
}

const IMAGE_DEFAULT_SECONDS = 3
const TEXT_TAGS = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "span",
  "blockquote",
  "figcaption",
  "label",
  "li",
])
const VISUAL_TAGS = new Set(["img", "video", "canvas", "svg", "picture", "iframe"])

function isElement(node: T.Node): node is T.Element {
  return "tagName" in node
}

function attr(node: T.Element, name: string): string | null {
  for (const a of node.attrs) if (a.name === name) return a.value
  return null
}

function hasAttr(node: T.Element, name: string): boolean {
  return node.attrs.some((a) => a.name === name)
}

function childrenOf(node: T.Node): T.Node[] {
  // parse5 keeps a <template>'s children on `content`, and sub-composition
  // files are wrapped in one.
  if (isElement(node) && node.tagName === "template") {
    return (node as T.Template).content.childNodes
  }
  return "childNodes" in node ? (node as T.ParentNode).childNodes : []
}

function spanOf(node: T.Element): ElementSpan | null {
  const loc = node.sourceCodeLocation
  if (!loc || !loc.startTag) return null
  const attrs: ElementSpan["attrs"] = {}
  for (const [name, at] of Object.entries(loc.attrs ?? {})) {
    attrs[name] = { start: at.startOffset, end: at.endOffset }
  }
  return {
    start: loc.startOffset,
    end: loc.endOffset,
    startTagStart: loc.startTag.startOffset,
    startTagEnd: loc.startTag.endOffset,
    endTagStart: loc.endTag ? loc.endTag.startOffset : null,
    attrs,
  }
}

function textOf(node: T.Node, limit = 80): string {
  let out = ""
  const walk = (n: T.Node): void => {
    // Leading whitespace doesn't count toward the limit, or an indented
    // element would look empty.
    if (out.trimStart().length >= limit * 2) return
    if (n.nodeName === "#text") {
      out += (n as T.TextNode).value
      return
    }
    if (isElement(n) && (n.tagName === "script" || n.tagName === "style")) return
    for (const child of childrenOf(n)) walk(child)
  }
  walk(node)
  return out.replace(/\s+/g, " ").trim().slice(0, limit)
}

function containsVisual(node: T.Element): boolean {
  for (const child of childrenOf(node)) {
    if (!isElement(child)) continue
    if (VISUAL_TAGS.has(child.tagName) || containsVisual(child)) return true
  }
  return false
}

function kindOf(node: T.Element): ClipKind {
  const tag = node.tagName
  if (tag === "video") return "video"
  if (tag === "audio") return "audio"
  if (tag === "img" || tag === "picture") return "image"
  if (hasAttr(node, "data-composition-src")) return "composition"
  if (TEXT_TAGS.has(tag)) return "text"
  if (!containsVisual(node) && textOf(node, 1).length > 0) return "text"
  return "element"
}

function basename(path: string): string {
  const clean = path.split(/[?#]/)[0] ?? path
  const name = clean.slice(clean.lastIndexOf("/") + 1)
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

function labelOf(node: T.Element, kind: ClipKind): string {
  const explicit = attr(node, "data-label") ?? attr(node, "data-name")
  if (explicit?.trim()) return explicit.trim()
  const src = attr(node, "src") ?? attr(node, "data-composition-src")
  if (src && (kind === "video" || kind === "audio" || kind === "image")) {
    return basename(src)
  }
  if (kind === "text") {
    const text = textOf(node, 48)
    if (text) return text
  }
  if (kind === "composition" && src) return basename(src).replace(/\.html?$/i, "")
  return attr(node, "id") ?? node.tagName
}

interface RawClip {
  element: ScannedElement
  clip: Clip
  rawStart: string
  rawDuration: string | null
  rawEnd: string | null
}

const START_EXPR = /^([A-Za-z_][\w-]*)(?:\s*([+-])\s*(\d+\.?\d*|\.\d+))?$/

/**
 * Reads a composition out of its HTML source.
 *
 * Never throws on malformed input: parse5 recovers the way a browser does and
 * anything Chop cannot make sense of becomes an entry in `issues`.
 */
export function scanComposition(html: string, options: ParseOptions = {}): Scan {
  const document = parse(html, { sourceCodeLocationInfo: true })
  const issues: CompositionIssue[] = []
  const mediaDurations = options.mediaDurations ?? {}

  let rootElement: ScannedElement | null = null
  const findRoot = (node: T.Node): void => {
    if (rootElement) return
    if (
      isElement(node) &&
      hasAttr(node, "data-composition-id") &&
      !hasAttr(node, "data-composition-src")
    ) {
      const span = spanOf(node)
      if (span) {
        rootElement = { node, span }
        return
      }
    }
    for (const child of childrenOf(node)) findRoot(child)
  }
  findRoot(document)

  // Narrowing through the closure above is lost on TypeScript.
  const root = rootElement as ScannedElement | null
  if (!root) {
    issues.push({
      code: "no_root",
      message:
        "No element with data-composition-id was found, so there is no timeline to show.",
    })
    return {
      html,
      root: null,
      elements: [],
      composition: { root: null, clips: [], duration: 0, maxTrack: -1, issues },
    }
  }

  const raws: RawClip[] = []
  const idCounts = new Map<string, number>()
  const collect = (node: T.Node, insideClip: boolean): void => {
    for (const child of childrenOf(node)) {
      if (!isElement(child)) continue
      const rawStart = attr(child, "data-start")
      const span = rawStart === null ? null : spanOf(child)
      if (rawStart !== null && span) {
        const id = (attr(child, "id") ?? "").trim()
        if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1)
        const kind = kindOf(child)
        const src = attr(child, "src") ?? attr(child, "data-composition-src")
        const rate = parseNumber(attr(child, "data-playback-rate"))
        const mediaStart =
          parseNumber(attr(child, "data-media-start")) ??
          parseNumber(attr(child, "data-playback-start"))
        const sourceDuration = src ? mediaDurations[src] : undefined
        raws.push({
          element: { node: child, span },
          rawStart,
          rawDuration: attr(child, "data-duration"),
          rawEnd: attr(child, "data-end"),
          clip: {
            id,
            key: "",
            editable: false,
            kind,
            tag: child.tagName,
            label: labelOf(child, kind),
            start: 0,
            duration: 0,
            end: 0,
            track: Math.max(
              0,
              Math.round(parseNumber(attr(child, "data-track-index")) ?? 0)
            ),
            startExpr: null,
            durationImplicit: false,
            mediaStart: Math.max(0, mediaStart ?? 0),
            playbackRate: rate && rate > 0 ? rate : 1,
            volume: parseNumber(attr(child, "data-volume")),
            src: src ?? null,
            hasAudio:
              kind === "audio" ||
              (kind === "video" &&
                attr(child, "data-has-audio") === "true" &&
                !hasAttr(child, "muted")),
            sourceDuration:
              typeof sourceDuration === "number" && sourceDuration > 0
                ? sourceDuration
                : null,
            nested: insideClip,
            zIndex: inlineZIndex(attr(child, "style") ?? ""),
          },
        })
        collect(child, true)
      } else {
        collect(child, insideClip)
      }
    }
  }
  collect(root.node, false)

  raws.forEach((raw, index) => {
    const { clip } = raw
    const unique = clip.id !== "" && idCounts.get(clip.id) === 1
    clip.editable = unique
    clip.key = unique ? clip.id : `@${index}`
    if (clip.id === "") {
      issues.push({
        code: "missing_id",
        clipKey: clip.key,
        message: `A <${clip.tag}> on the timeline has no id, so it can't be edited here.`,
      })
    } else if (!unique) {
      issues.push({
        code: "duplicate_id",
        clipKey: clip.key,
        message: `More than one element uses id="${clip.id}", so it can't be edited here.`,
      })
    }
  })

  const rootDeclared = parseNumber(attr(root.node, "data-duration"))
  const byId = new Map<string, RawClip>()
  for (const raw of raws) if (raw.clip.editable) byId.set(raw.clip.id, raw)

  // Starts can point at another clip's end, so resolve on demand and guard
  // against cycles. An unresolved reference lands at 0, as the runtime does.
  const state = new Map<RawClip, "pending" | "done">()
  const resolve = (raw: RawClip): void => {
    if (state.get(raw) === "done") return
    state.set(raw, "pending")
    const { clip } = raw
    const numeric = parseNumber(raw.rawStart)
    if (numeric !== null) {
      clip.start = Math.max(0, numeric)
    } else {
      clip.startExpr = raw.rawStart.trim()
      const match = START_EXPR.exec(clip.startExpr)
      const target = match ? byId.get(match[1]!) : undefined
      if (!match) {
        issues.push({
          code: "bad_start",
          clipKey: clip.key,
          message: `"${raw.rawStart}" is not a time Chop can read; treating it as 0.`,
        })
      } else if (!target || state.get(target) === "pending") {
        issues.push({
          code: "unresolved_start",
          clipKey: clip.key,
          message: `data-start="${raw.rawStart}" points at a clip that doesn't resolve; treating it as 0.`,
        })
      } else {
        resolve(target)
        const offset = match[3] ? Number(match[3]) * (match[2] === "-" ? -1 : 1) : 0
        clip.start = Math.max(0, target.clip.end + offset)
      }
    }

    const declared = parseNumber(raw.rawDuration)
    const legacyEnd = parseNumber(raw.rawEnd)
    if (declared !== null && declared > 0) {
      clip.duration = declared
    } else {
      if (raw.rawDuration !== null) {
        issues.push({
          code: "bad_duration",
          clipKey: clip.key,
          message: `data-duration="${raw.rawDuration}" is not a positive number.`,
        })
      }
      clip.durationImplicit = true
      if (legacyEnd !== null && legacyEnd > clip.start) {
        clip.duration = legacyEnd - clip.start
      } else if (
        (clip.kind === "video" || clip.kind === "audio") &&
        clip.sourceDuration !== null
      ) {
        clip.duration = Math.max(
          0,
          (clip.sourceDuration - clip.mediaStart) / clip.playbackRate
        )
      } else if (clip.kind === "image") {
        clip.duration = IMAGE_DEFAULT_SECONDS
      } else {
        clip.duration = Math.max(0, (rootDeclared ?? 0) - clip.start)
      }
    }
    clip.start = roundSeconds(clip.start)
    clip.duration = roundSeconds(clip.duration)
    clip.end = roundSeconds(clip.start + clip.duration)
    state.set(raw, "done")
  }
  for (const raw of raws) resolve(raw)

  const clips = raws.map((raw) => raw.clip)
  const furthest = clips.reduce((max, clip) => Math.max(max, clip.end), 0)
  const compositionRoot: CompositionRoot = {
    compositionId: attr(root.node, "data-composition-id") ?? "",
    width: parseNumber(attr(root.node, "data-width")) ?? 1920,
    height: parseNumber(attr(root.node, "data-height")) ?? 1080,
    fps: parseNumber(attr(root.node, "data-fps")) ?? 30,
    duration: rootDeclared !== null && rootDeclared > 0 ? rootDeclared : furthest,
    durationImplicit: !(rootDeclared !== null && rootDeclared > 0),
  }

  return {
    html,
    root,
    elements: raws.map((raw) => raw.element),
    composition: {
      root: compositionRoot,
      clips,
      duration: Math.max(compositionRoot.duration, furthest),
      maxTrack: clips.reduce((max, clip) => Math.max(max, clip.track), -1),
      issues,
    },
  }
}

export function parseComposition(
  html: string,
  options: ParseOptions = {}
): Composition {
  return scanComposition(html, options).composition
}

/** The furthest end among clips, ignoring the root's own declared length. */
export function furthestClipEnd(composition: Composition): number {
  return composition.clips.reduce((max, clip) => Math.max(max, clip.end), 0)
}

/** True when the root's length is simply following its clips. */
export function rootTracksClips(composition: Composition): boolean {
  if (!composition.root) return false
  // With nothing on the timeline the declared length is only a placeholder,
  // so the first clip sets the real one.
  if (composition.clips.length === 0) return true
  return (
    composition.root.durationImplicit ||
    Math.abs(composition.root.duration - furthestClipEnd(composition)) <=
      EPSILON * 2
  )
}

const Z_INDEX = /(^|;)(\s*)z-index\s*:\s*(-?\d+)\s*(?:!important\s*)?/i

/** The `z-index` declared in an inline style, or null. */
export function inlineZIndex(style: string): number | null {
  const match = Z_INDEX.exec(style)
  return match ? Number(match[3]) : null
}

/** An inline style with its `z-index` set, touching nothing else in it. */
export function withInlineZIndex(style: string, zIndex: number): string {
  const value = Math.round(zIndex)
  if (Z_INDEX.test(style)) {
    return style.replace(Z_INDEX, (_all, lead: string, space: string) => `${lead}${space}z-index:${value}`)
  }
  const trimmed = style.trimEnd()
  if (trimmed === "") return `z-index:${value}`
  return `${trimmed}${trimmed.endsWith(";") ? "" : ";"} z-index:${value}`
}
