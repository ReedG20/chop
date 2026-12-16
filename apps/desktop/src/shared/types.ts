import type { Composition, EditFailure, EditOp } from "@workspace/composition"

/* ------------------------------------------------------------------ */
/* Settings and toolchain                                              */
/* ------------------------------------------------------------------ */

export type ThemeSetting = "system" | "light" | "dark"

/**
 * How much the agent may do without asking.
 * - `ask`: asks before changing files or running commands.
 * - `edit`: changes files in the project freely, asks before commands.
 * - `full`: never asks.
 */
export type PermissionLevel = "ask" | "edit" | "full"

export interface AppSettings {
  theme: ThemeSetting
  /** The desk the panels rest on has the grain and fibres of a sheet of paper. */
  paper: boolean
  /** Koi drift behind a chat with nothing said in it yet. */
  koi: boolean
  /** A model value from the Claude Code model list, or null for its default. */
  model: string | null
  effort: string | null
  permission: PermissionLevel
  /** Overrides the `claude` found on PATH. */
  claudePath: string | null
  projectsDir: string
  snapping: boolean
}

export interface ModelOption {
  value: string
  label: string
  description: string
  efforts: string[]
}

export interface ClaudeAccount {
  email: string | null
  organization: string | null
  /** For example "Claude Max" or "API key". */
  plan: string
  usesSubscription: boolean
}

export type ClaudeStatus =
  | { state: "checking" }
  | { state: "missing"; message: string }
  | { state: "signed-out"; version: string; message: string }
  | { state: "error"; version: string | null; message: string }
  | {
      state: "ready"
      version: string
      path: string
      account: ClaudeAccount
      models: ModelOption[]
    }

export interface BinaryStatus {
  found: boolean
  path: string | null
  version: string | null
}

export interface Toolchain {
  claude: ClaudeStatus
  ffmpeg: BinaryStatus
  ffprobe: BinaryStatus
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

export type CanvasPreset = "landscape" | "portrait" | "square"

export const CANVAS_PRESETS: Record<
  CanvasPreset,
  { label: string; hint: string; width: number; height: number }
> = {
  landscape: { label: "Landscape", hint: "16:9", width: 1920, height: 1080 },
  portrait: { label: "Portrait", hint: "9:16", width: 1080, height: 1920 },
  square: { label: "Square", hint: "1:1", width: 1080, height: 1080 },
}

export interface RecentProject {
  path: string
  name: string
  openedAt: number
  /** False when the folder has gone missing since it was last opened. */
  exists: boolean
}

export type MediaKind = "video" | "audio" | "image"

export interface MediaAsset {
  /** Path relative to the project folder, with forward slashes. */
  path: string
  name: string
  kind: MediaKind
  bytes: number
  /** Null until probed, and for images. */
  duration: number | null
  width: number | null
  height: number | null
  hasAudio: boolean
  /** False when ffprobe could not read the file. */
  readable: boolean
  /** True for a file made for the edit, under `generated/`, rather than one the person brought in. */
  generated: boolean
}

export type ChangeSource = "load" | "user" | "agent" | "external" | "undo" | "redo"

export interface ProjectState {
  path: string
  name: string
  /** Base URL the project folder is served from, ending in a slash. */
  baseUrl: string
  /** Bumped on every change to the composition file. */
  revision: number
  composition: Composition
  media: MediaAsset[]
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
  lastChange: ChangeSource
}

export interface ApplyOpsResult {
  failures: EditFailure[]
  createdIds: string[]
}

export interface AddClipRequest {
  assetPath: string
  start: number
  /** Omit to use the first track with room. */
  track?: number
}

export interface Waveform {
  /** Peak samples per second of audio. */
  rate: number
  /** Peak amplitude per bucket, 0 to 255. */
  peaks: number[]
}

/** A file's sound, extracted so Chop can play it sample-exactly. */
export interface AudioTrack {
  url: string
  sampleRate: number
  channels: number
}

export interface Filmstrip {
  url: string
  /** Seconds between tiles. */
  interval: number
  count: number
  tileWidth: number
  tileHeight: number
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export type RenderQuality = "draft" | "standard" | "high"

export interface RenderRequest {
  quality: RenderQuality
  fps: number
  outputPath: string
}

export type RenderState =
  | { status: "idle" }
  | {
      status: "running"
      /** 0 to 100. */
      percent: number
      stage: string
      outputPath: string
    }
  | { status: "done"; outputPath: string; seconds: number }
  | { status: "failed"; message: string; log: string }
  | { status: "cancelled" }

/* ------------------------------------------------------------------ */
/* Agent                                                               */
/* ------------------------------------------------------------------ */

export type ToolStatus = "running" | "done" | "error" | "denied"

/**
 * A file handed to Chop along with one message: a reference, a script, a
 * screenshot. It is something to look at, kept apart from the project's media.
 */
export interface Attachment {
  /** The file's own name, as the person knows it. */
  name: string
  /** Where Chop keeps its copy, relative to the project folder. */
  path: string
}

export type ThreadItem =
  | { id: string; kind: "user"; text: string; context: string | null; at: number; attachments?: Attachment[] }
  | { id: string; kind: "assistant"; text: string; streaming: boolean }
  | { id: string; kind: "thinking"; text: string; streaming: boolean }
  | {
      id: string
      kind: "tool"
      toolUseId: string
      name: string
      input: Record<string, unknown>
      status: ToolStatus
      /** Start of the tool's output, for the expanded view. */
      result: string | null
    }
  | {
      id: string
      kind: "notice"
      level: "info" | "warning" | "error"
      text: string
      /** Offers a button that opens Settings, for sign-in problems. */
      action?: "settings"
    }
  | { id: string; kind: "turn"; seconds: number; stopped: boolean }

export interface QuestionOption {
  label: string
  description: string
}

export interface Question {
  question: string
  header: string
  multiSelect: boolean
  options: QuestionOption[]
}

export type PendingRequest =
  | {
      id: string
      kind: "permission"
      toolName: string
      input: Record<string, unknown>
      /** Why Claude Code is asking, when it says. */
      reason: string | null
    }
  | { id: string; kind: "question"; questions: Question[] }

export type RequestResponse =
  | { kind: "permission"; decision: "allow" | "allow-session" | "deny"; feedback?: string }
  | { kind: "question"; answers: Record<string, string> }
  /** Dismissed. `feedback` carries what the person said instead, if anything. */
  | { kind: "cancel"; feedback?: string }

export type ThreadStatus = "idle" | "starting" | "running" | "stopping"

export interface ThreadState {
  id: string
  title: string
  status: ThreadStatus
  /** A short line under the working indicator, such as "Compacting". */
  activity: string | null
  items: ThreadItem[]
  requests: PendingRequest[]
  /**
   * Messages typed while a turn was running. They join the thread when their
   * own turn starts, so each sits right above the work it asked for.
   */
  queued: QueuedMessage[]
  updatedAt: number
}

export interface ThreadSummary {
  id: string
  title: string
  updatedAt: number
  running: boolean
}

/** A message waiting for the turn in progress to end. */
export type QueuedMessage = Extract<ThreadItem, { kind: "user" }>

export type ThreadEvent =
  | { type: "snapshot"; thread: ThreadState }
  | { type: "item"; threadId: string; item: ThreadItem }
  | { type: "delta"; threadId: string; itemId: string; text: string }
  | {
      type: "meta"
      threadId: string
      status: ThreadStatus
      activity: string | null
      requests: PendingRequest[]
      title: string
      queued: QueuedMessage[]
    }
  /** Queued messages that a stop left unsent, handed back to the message box. */
  | { type: "unsent"; threadId: string; messages: QueuedMessage[] }

/** What the user is looking at, sent along with each message. */
export interface EditorContext {
  playhead: number
  selection: string[]
  playing: boolean
}

export type EditorCommand =
  | { type: "seek"; time: number }
  | { type: "select"; ids: string[] }

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */

export type MenuCommand =
  | "new-project"
  | "open-project"
  | "close-project"
  | "import-media"
  | "export"
  | "undo"
  | "redo"
  | "delete"
  | "split"
  | "duplicate"
  | "bring-to-front"
  | "send-to-back"
  | "select-all"
  | "deselect"
  | "play-pause"
  | "zoom-in"
  | "zoom-out"
  | "zoom-fit"
  | "new-chat"
  | "focus-chat"
  | "settings"
  | "toggle-snapping"
  | "view-chat"
  | "view-watch"
  | "view-edit"

export interface Bootstrap {
  version: string
  settings: AppSettings
  toolchain: Toolchain
  recents: RecentProject[]
  project: ProjectState | null
  /** True in end-to-end tests, which disable a few animations and dialogs. */
  testing: boolean
}

export type { Composition, EditFailure, EditOp }
