/**
 * The timeline model Chop reads out of a HyperFrames composition.
 *
 * The HTML file is the only source of truth: there is no separate project
 * model to keep in sync. Everything here is derived from one parse and can be
 * thrown away and rebuilt at any time, which is what lets the agent and the
 * timeline edit the same file.
 */

export type ClipKind =
  | "video"
  | "audio"
  | "image"
  | "text"
  | "composition"
  | "element"

export interface Clip {
  /** The element's `id`. Empty when the element has none. */
  id: string
  /** Unique within one parse even when ids are missing or repeated. */
  key: string
  /** False when the element has no id or shares it: Chop can show it but not address it. */
  editable: boolean
  kind: ClipKind
  tag: string
  label: string
  /** Resolved seconds on the composition clock. */
  start: number
  duration: number
  end: number
  track: number
  /** The raw `data-start` when it is a relative expression such as `intro + 0.5`. */
  startExpr: string | null
  /** True when the element carries no `data-duration`, so `duration` is derived. */
  durationImplicit: boolean
  /** Seconds into the source where playback begins (`data-media-start`). */
  mediaStart: number
  playbackRate: number
  /** `data-volume`, or null when the element does not set one. */
  volume: number | null
  src: string | null
  /** True for audio, and for video that declares `data-has-audio`. */
  hasAudio: boolean
  /** Length of the source file in seconds, when the host supplied it. */
  sourceDuration: number | null
  /** True when the element sits inside another timed element. */
  nested: boolean
  /**
   * The `z-index` in the element's own `style`, which decides what paints in
   * front. Null when it has none there (a stylesheet may still set one).
   */
  zIndex: number | null
}

export interface CompositionRoot {
  compositionId: string
  width: number
  height: number
  fps: number
  duration: number
  /** True when the root carries no `data-duration`. */
  durationImplicit: boolean
}

export type IssueCode =
  | "no_root"
  | "missing_id"
  | "duplicate_id"
  | "bad_start"
  | "unresolved_start"
  | "bad_duration"

export interface CompositionIssue {
  code: IssueCode
  message: string
  clipKey?: string
}

export interface Composition {
  root: CompositionRoot | null
  clips: Clip[]
  /** The furthest clip end, or the root's duration when that is longer. */
  duration: number
  /** Highest track index in use, or -1 when there are no clips. */
  maxTrack: number
  issues: CompositionIssue[]
}

export interface ParseOptions {
  /**
   * Source lengths in seconds, keyed by the `src` attribute exactly as it is
   * written in the file. Used to size media that has no `data-duration` and
   * to stop a trim running past the end of the file.
   */
  mediaDurations?: Record<string, number>
}

export type EditOp =
  | {
      type: "set"
      id: string
      start?: number
      duration?: number
      track?: number
      mediaStart?: number
      volume?: number
      playbackRate?: number
      /** Written to the element's inline style. Higher paints in front. */
      zIndex?: number
    }
  | { type: "delete"; ids: string[] }
  | { type: "split"; id: string; at: number }
  | { type: "duplicate"; id: string; start: number; track: number }
  | { type: "insert"; html: string }
  | { type: "setRootDuration"; duration: number }

export interface EditFailure {
  op: EditOp
  reason: string
}

export interface EditResult {
  html: string
  composition: Composition
  /** Ids created by `split`, `duplicate` and `insert`, in op order. */
  createdIds: string[]
  failures: EditFailure[]
  changed: boolean
}
