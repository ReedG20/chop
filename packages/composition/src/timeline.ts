import { MIN_CLIP_SECONDS } from "./edit"
import { EPSILON, clamp, quantize, roundSeconds } from "./numbers"
import type { Clip, Composition, EditOp } from "./types"

/**
 * The arithmetic behind timeline gestures, kept free of any UI so it can be
 * tested directly. Every function takes clips as they are now and a proposed
 * change, and returns the nearest change that is actually allowed.
 */

export interface Placement {
  key: string
  start: number
  track: number
}

function isMedia(clip: Clip): boolean {
  return clip.kind === "video" || clip.kind === "audio"
}

export function minClipSeconds(fps: number): number {
  return fps > 0 ? Math.max(1 / fps, MIN_CLIP_SECONDS / 2) : MIN_CLIP_SECONDS
}

/** True when two spans on the same track share more than an edge. */
export function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd - EPSILON && bStart < aEnd - EPSILON
}

function others(clips: Clip[], track: number, ignore: ReadonlySet<string>): Clip[] {
  return clips.filter((clip) => clip.track === track && !ignore.has(clip.key))
}

export function isFree(
  clips: Clip[],
  track: number,
  start: number,
  end: number,
  ignore: ReadonlySet<string>
): boolean {
  return !others(clips, track, ignore).some((clip) =>
    overlaps(start, end, clip.start, clip.end)
  )
}

/**
 * The start closest to `desired` at which a clip of `duration` fits on
 * `track` without overlapping anything. Always succeeds, because the space
 * after the last clip is unbounded.
 */
export function nearestFreeStart(
  clips: Clip[],
  track: number,
  desired: number,
  duration: number,
  ignore: ReadonlySet<string>
): number {
  const start = Math.max(0, desired)
  if (isFree(clips, track, start, start + duration, ignore)) return start
  const blockers = others(clips, track, ignore).sort((a, b) => a.start - b.start)
  // Candidate slots: flush against either side of every blocker, and at 0.
  const candidates = [0]
  for (const blocker of blockers) {
    candidates.push(blocker.end, blocker.start - duration)
  }
  let best: number | null = null
  for (const candidate of candidates) {
    if (candidate < -EPSILON) continue
    const at = Math.max(0, candidate)
    if (!isFree(clips, track, at, at + duration, ignore)) continue
    if (best === null || Math.abs(at - start) < Math.abs(best - start)) best = at
  }
  return roundSeconds(best ?? blockers.at(-1)?.end ?? start)
}

/** The lowest track on which `[start, end)` is free. */
export function firstFreeTrack(
  clips: Clip[],
  start: number,
  end: number,
  fromTrack = 0
): number {
  for (let track = Math.max(0, fromTrack); ; track++) {
    if (isFree(clips, track, start, end, new Set())) return track
  }
}

export interface SnapResult {
  /** Seconds to add to the proposed delta so a point lands on a target. */
  adjust: number
  /** The time snapped to, for drawing a guide. Null when nothing was in range. */
  target: number | null
}

/**
 * Finds the smallest nudge that puts one of `points` exactly on one of
 * `targets`, if any pair is within `threshold` seconds.
 */
export function snap(
  points: number[],
  targets: number[],
  threshold: number
): SnapResult {
  let best: SnapResult = { adjust: 0, target: null }
  let bestDistance = threshold
  for (const point of points) {
    for (const target of targets) {
      const distance = Math.abs(target - point)
      if (distance <= bestDistance + EPSILON) {
        if (distance < bestDistance - EPSILON || best.target === null) {
          best = { adjust: target - point, target }
          bestDistance = distance
        }
      }
    }
  }
  return best
}

/** Edges worth snapping to: 0, the composition end, and every other clip's ends. */
export function snapTargets(
  composition: Composition,
  ignore: ReadonlySet<string>,
  extra: number[] = []
): number[] {
  const targets = new Set<number>([0, ...extra])
  if (composition.root) targets.add(roundSeconds(composition.root.duration))
  for (const clip of composition.clips) {
    if (ignore.has(clip.key)) continue
    targets.add(clip.start)
    targets.add(clip.end)
  }
  return [...targets]
}

export interface MoveRequest {
  clips: Clip[]
  moving: ReadonlySet<string>
  deltaSeconds: number
  deltaTracks: number
  fps: number
}

export interface MoveResult {
  placements: Placement[]
  /** False when the request could not be honoured and the clips stay put. */
  moved: boolean
}

/**
 * Where a dragged selection lands. The group keeps its shape, can't cross 0
 * or track 0, and can't come to rest on top of a clip that isn't moving. A
 * single clip slides into the nearest gap; a group that doesn't fit stays
 * where it was.
 */
export function resolveMove(request: MoveRequest): MoveResult {
  const { clips, moving, fps } = request
  const group = clips.filter((clip) => moving.has(clip.key))
  if (group.length === 0) return { placements: [], moved: false }

  const earliest = Math.min(...group.map((clip) => clip.start))
  const lowest = Math.min(...group.map((clip) => clip.track))
  const deltaTracks = Math.max(-lowest, Math.round(request.deltaTracks))
  // Quantize where the group's leading edge lands, not the delta, so a clip
  // that began off the frame grid ends up on it.
  const landed = quantize(Math.max(0, earliest + request.deltaSeconds), fps)
  const deltaSeconds = landed - earliest

  const place = (dt: number, dTrack: number): Placement[] =>
    group.map((clip) => ({
      key: clip.key,
      start: roundSeconds(Math.max(0, clip.start + dt)),
      track: clip.track + dTrack,
    }))
  const fits = (placements: Placement[]): boolean =>
    placements.every((placement) => {
      const clip = group.find((c) => c.key === placement.key)!
      return isFree(
        clips,
        placement.track,
        placement.start,
        placement.start + clip.duration,
        moving
      )
    })

  const proposed = place(deltaSeconds, deltaTracks)
  if (fits(proposed)) {
    return {
      placements: proposed,
      moved: Math.abs(deltaSeconds) > EPSILON || deltaTracks !== 0,
    }
  }

  if (group.length === 1) {
    const clip = group[0]!
    const track = clip.track + deltaTracks
    const start = nearestFreeStart(
      clips,
      track,
      clip.start + deltaSeconds,
      clip.duration,
      moving
    )
    return {
      placements: [{ key: clip.key, start, track }],
      moved: Math.abs(start - clip.start) > EPSILON || track !== clip.track,
    }
  }

  return { placements: place(0, 0), moved: false }
}

export interface TrimResult {
  start: number
  duration: number
  mediaStart: number
}

function neighbours(
  clips: Clip[],
  clip: Clip
): { before: number; after: number } {
  let before = 0
  let after = Infinity
  for (const other of clips) {
    if (other.key === clip.key || other.track !== clip.track) continue
    if (other.end <= clip.start + EPSILON) before = Math.max(before, other.end)
    if (other.start >= clip.end - EPSILON) after = Math.min(after, other.start)
  }
  return { before, after }
}

/**
 * Dragging a clip's left edge. The right edge stays put, and for video and
 * audio the in-point moves with the edge so the same frames stay under the
 * same times. The edge stops at the previous clip, at 0, and at the first
 * frame of the source.
 */
export function trimStart(
  clips: Clip[],
  clip: Clip,
  proposedStart: number,
  fps: number
): TrimResult {
  const { before } = neighbours(clips, clip)
  const sourceLimit = isMedia(clip)
    ? clip.start - clip.mediaStart / clip.playbackRate
    : 0
  const min = Math.max(0, before, sourceLimit)
  const max = clip.end - minClipSeconds(fps)
  let start = clamp(quantize(proposedStart, fps), min, max)
  // Quantizing can step just past a limit; the limit wins.
  start = roundSeconds(clamp(start, min, max))
  const moved = start - clip.start
  return {
    start,
    duration: roundSeconds(clip.end - start),
    mediaStart: isMedia(clip)
      ? roundSeconds(Math.max(0, clip.mediaStart + moved * clip.playbackRate))
      : clip.mediaStart,
  }
}

/**
 * Dragging a clip's right edge. It stops at the next clip and, when the
 * length of the source is known, at its last frame.
 */
export function trimEnd(
  clips: Clip[],
  clip: Clip,
  proposedEnd: number,
  fps: number
): TrimResult {
  const { after } = neighbours(clips, clip)
  const sourceLimit =
    isMedia(clip) && clip.sourceDuration !== null
      ? clip.start + (clip.sourceDuration - clip.mediaStart) / clip.playbackRate
      : Infinity
  const min = clip.start + minClipSeconds(fps)
  const max = Math.max(min, Math.min(after, sourceLimit))
  const end = clamp(quantize(proposedEnd, fps), min, max)
  return {
    start: clip.start,
    duration: roundSeconds(end - clip.start),
    mediaStart: clip.mediaStart,
  }
}

/** Editable clips under `time`, for splitting at the playhead. */
export function clipsAt(composition: Composition, time: number): Clip[] {
  return composition.clips.filter(
    (clip) => clip.editable && time > clip.start + EPSILON && time < clip.end - EPSILON
  )
}

/**
 * The edits that put clips in front of, or behind, everything else that
 * paints. Order is the inline `z-index`; audio has none, and clips whose order
 * comes from a stylesheet are left where they are.
 *
 * Returns nothing when the clips are already where they were asked to go.
 */
export function restackOps(clips: Clip[], ids: string[], to: "front" | "back"): EditOp[] {
  const paints = (clip: Clip): boolean => clip.kind !== "audio"
  const moving = clips
    .filter((clip) => clip.editable && paints(clip) && ids.includes(clip.id))
    // Several clips moved together keep their order among themselves.
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
  if (moving.length === 0) return []
  const others = clips.filter(
    (clip): clip is Clip & { zIndex: number } =>
      paints(clip) && clip.zIndex !== null && !moving.includes(clip)
  )

  if (to === "front") {
    const top = others.reduce((max, clip) => Math.max(max, clip.zIndex), 0)
    if (moving.every((clip) => clip.zIndex !== null && clip.zIndex > top)) return []
    return moving.map((clip, index) => ({ type: "set", id: clip.id, zIndex: top + 1 + index }))
  }

  const bottom = others.reduce((min, clip) => Math.min(min, clip.zIndex), Infinity)
  if (bottom === Infinity) {
    return moving.every((clip) => clip.zIndex !== null)
      ? []
      : moving.map((clip, index) => ({ type: "set", id: clip.id, zIndex: 1 + index }))
  }
  if (moving.every((clip) => clip.zIndex !== null && clip.zIndex < bottom)) return []
  // Layers at zero or below can fall behind the composition's own background,
  // so when there is no room underneath, everything else moves up instead.
  const shift = Math.max(0, moving.length + 1 - bottom)
  const ops: EditOp[] = []
  if (shift > 0) {
    for (const clip of others) {
      if (clip.editable) ops.push({ type: "set", id: clip.id, zIndex: clip.zIndex + shift })
    }
  }
  const first = bottom + shift - moving.length
  moving.forEach((clip, index) => ops.push({ type: "set", id: clip.id, zIndex: first + index }))
  return ops
}
