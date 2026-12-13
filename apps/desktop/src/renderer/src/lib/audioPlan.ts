import type { Clip } from "@workspace/composition"

/**
 * Deciding which clips Chop plays itself.
 *
 * The preview lists every audible clip it holds; each one that lines up with
 * a clip on Chop's timeline, and that Chop can reproduce exactly, becomes a
 * voice. Everything else stays with the preview's own playback.
 */

/** One audible clip, as the preview describes it when asked who should play it. */
export interface ParentCopy {
  kind: "audio" | "video"
  /** Absolute URL of the file. */
  src: string
  start: number
  duration: number
  mediaStart: number
  loop: boolean
  /** Tells apart clips that are otherwise identical. */
  layer?: number
  attrs: Record<string, string>
}

/** A stretch of one source file, placed on the composition clock. */
export interface Voice {
  /** Changes whenever anything about how the voice sounds does. */
  id: string
  /** The preview's name for the clip. Sending it back silences the preview's copy. */
  claim: string
  /** Project-relative path of the source. */
  path: string
  start: number
  duration: number
  mediaStart: number
  volume: number
  fadeIn: number
  fadeOut: number
}

/** The preview takes at most this many claims in one message, each no longer than the second number. */
const MAX_CLAIMS = 1000
const MAX_CLAIM_LENGTH = 8192
/** Sound shaping that only the preview knows how to apply. */
const PREVIEW_ONLY = ["data-automation", "data-fx-chain", "data-audio-group"]
const CLOSE = 1e-3

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

/** Reads the preview's list, keeping only entries that are fully formed. */
export function readCopies(value: unknown): ParentCopy[] {
  if (!Array.isArray(value)) return []
  const copies: ParentCopy[] = []
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null) continue
    const raw = item as Record<string, unknown>
    if (raw.kind !== "audio" && raw.kind !== "video") continue
    if (typeof raw.src !== "string" || !finite(raw.start) || !finite(raw.mediaStart)) continue
    const attrs: Record<string, string> = {}
    if (typeof raw.attrs === "object" && raw.attrs !== null) {
      for (const [name, text] of Object.entries(raw.attrs)) {
        if (typeof text === "string") attrs[name] = text
      }
    }
    copies.push({
      kind: raw.kind,
      src: raw.src,
      start: raw.start,
      duration: typeof raw.duration === "number" ? raw.duration : Number.POSITIVE_INFINITY,
      mediaStart: raw.mediaStart,
      loop: raw.loop === true,
      ...(finite(raw.layer) ? { layer: raw.layer } : {}),
      attrs,
    })
  }
  return copies
}

/** The preview's own name for a clip: the same fields, in the same order, as its runtime uses. */
export function copyKey(copy: ParentCopy): string {
  return JSON.stringify([copy.kind, copy.src, copy.start, copy.mediaStart, copy.layer ?? 0])
}

/** The project-relative path a `src` points at, or null when it leaves the project. */
export function projectPath(src: string, baseUrl: string): string | null {
  if (!baseUrl) return null
  try {
    const url = new URL(src, `${baseUrl}index.html`)
    const base = new URL(baseUrl)
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null
    const path = decodeURIComponent(url.pathname.slice(base.pathname.length))
    return path && !path.endsWith("/") ? path : null
  } catch {
    return null
  }
}

function seconds(text: string | undefined): number {
  const value = Number.parseFloat(text ?? "")
  return Number.isFinite(value) && value > 0 ? value : 0
}

/** Fades that overlap are shortened in proportion, as the preview does. */
function fitFades(fadeIn: number, fadeOut: number, duration: number): { fadeIn: number; fadeOut: number } {
  const total = fadeIn + fadeOut
  if (total <= duration || total <= 0) return { fadeIn, fadeOut }
  const scale = duration / total
  return { fadeIn: fadeIn * scale, fadeOut: fadeOut * scale }
}

/**
 * Pairs the preview's clips with the timeline's and returns the ones Chop
 * will play. A clip is left to the preview when its speed is changed (the
 * preview keeps the pitch, a plain buffer would not), when it loops, or when
 * it carries effects.
 */
export function planVoices(copies: ParentCopy[], clips: Clip[], baseUrl: string): Voice[] {
  const pool = clips
    .filter((clip) => (clip.kind === "audio" || clip.kind === "video") && clip.src)
    .map((clip) => ({ clip, path: projectPath(clip.src ?? "", baseUrl), taken: false }))
  const voices: Voice[] = []
  for (const copy of copies) {
    if (voices.length >= MAX_CLAIMS) break
    const path = projectPath(copy.src, baseUrl)
    if (!path) continue
    const match = pool.find(
      (entry) =>
        !entry.taken &&
        entry.clip.kind === copy.kind &&
        entry.path === path &&
        Math.abs(entry.clip.mediaStart - copy.mediaStart) < CLOSE &&
        // A relative start is only a number once it is resolved, which the preview's listing does not do.
        (entry.clip.startExpr !== null || Math.abs(entry.clip.start - copy.start) < CLOSE)
    )
    if (!match) continue
    match.taken = true
    const { clip } = match
    const claim = copyKey(copy)
    if (
      copy.loop ||
      clip.playbackRate !== 1 ||
      !(clip.duration > 0) ||
      claim.length > MAX_CLAIM_LENGTH ||
      PREVIEW_ONLY.some((name) => name in copy.attrs)
    ) {
      continue
    }
    const volume = Math.max(0, clip.volume ?? 1)
    const fades = fitFades(seconds(copy.attrs["data-fade-in"]), seconds(copy.attrs["data-fade-out"]), clip.duration)
    voices.push({
      id: [claim, path, clip.start, clip.duration, clip.mediaStart, volume, fades.fadeIn, fades.fadeOut].join("|"),
      claim,
      path,
      start: clip.start,
      duration: clip.duration,
      mediaStart: clip.mediaStart,
      volume,
      ...fades,
    })
  }
  return voices
}

/** How loud a voice is `elapsed` seconds into its clip. Fades are linear. */
export function voiceGain(voice: Voice, elapsed: number): number {
  let gain = voice.volume
  if (voice.fadeIn > 0) gain *= Math.min(1, Math.max(0, elapsed / voice.fadeIn))
  if (voice.fadeOut > 0) gain *= Math.min(1, Math.max(0, (voice.duration - elapsed) / voice.fadeOut))
  return gain
}

/**
 * The corners of a voice's volume from `into` seconds onward: the level to
 * start at, then every point where a fade begins or ends. Straight lines
 * between them reproduce the envelope.
 */
export function gainPoints(voice: Voice, into: number): { at: number; value: number }[] {
  const points = [{ at: into, value: voiceGain(voice, into) }]
  if (voice.fadeIn <= 0 && voice.fadeOut <= 0) return points
  for (const at of [voice.fadeIn, voice.duration - voice.fadeOut, voice.duration]) {
    if (at > (points.at(-1)?.at ?? into) + 1e-6) points.push({ at, value: voiceGain(voice, at) })
  }
  return points
}
