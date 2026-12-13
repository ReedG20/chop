import type {
  AddClipRequest,
  Attachment,
  AudioTrack,
  AppSettings,
  ApplyOpsResult,
  Bootstrap,
  CanvasPreset,
  EditOp,
  EditorCommand,
  EditorContext,
  Filmstrip,
  MediaAsset,
  MenuCommand,
  ProjectState,
  RecentProject,
  RenderRequest,
  RenderState,
  RequestResponse,
  ThreadEvent,
  ThreadState,
  ThreadSummary,
  Toolchain,
  Waveform,
} from "./types"

/**
 * The whole surface between the renderer and the main process. The preload
 * script exposes exactly these calls as `window.chop`, and the main process
 * registers a handler for each: a channel that is not listed here does not
 * exist.
 */
export interface Requests {
  "app:bootstrap": () => Bootstrap
  "app:set-settings": (patch: Partial<AppSettings>) => AppSettings
  "app:check-toolchain": () => Toolchain
  "app:open-external": (url: string) => void
  "app:reveal": (path: string) => void
  "app:choose-folder": (title: string) => string | null

  "project:create": (input: {
    name: string
    preset: CanvasPreset
    parentDir?: string
  }) => ProjectState
  /** Shows the open dialog when `path` is omitted. Null if the user cancelled. */
  "project:open": (path?: string) => ProjectState | null
  "project:close": () => void
  "project:forget": (path: string) => RecentProject[]
  "project:apply": (input: { ops: EditOp[]; label: string }) => ApplyOpsResult
  "project:undo": () => void
  "project:redo": () => void
  /** Copies files into the project. Shows the picker when `paths` is omitted. */
  "project:import": (paths?: string[]) => { assets: MediaAsset[]; skipped: string[] }
  "project:add-clip": (request: AddClipRequest) => ApplyOpsResult
  "project:waveform": (assetPath: string) => Waveform | null
  "project:filmstrip": (assetPath: string) => Filmstrip | null
  /** Null when the file has no sound Chop can play itself; the preview then plays it. */
  "project:audio": (assetPath: string) => AudioTrack | null

  "render:choose-output": () => string | null
  "render:start": (request: RenderRequest) => void
  "render:cancel": () => void

  "agent:threads": () => ThreadSummary[]
  /** Opens the most recent thread, or a new one when `id` is "new". */
  "agent:open": (id?: string) => ThreadState
  "agent:delete": (id: string) => ThreadSummary[]
  /**
   * Copies files into the project's private folder, ready to go with the next
   * message. `files` are ones with no place on disk, like a pasted screenshot.
   */
  "agent:attach": (input: {
    paths: string[]
    files: { name: string; data: ArrayBuffer }[]
  }) => { attachments: Attachment[]; skipped: string[] }
  /** Throws away an attachment that was not sent after all. */
  "agent:detach": (path: string) => void
  "agent:send": (input: {
    threadId: string
    text: string
    context: EditorContext
    attachments: Attachment[]
  }) => void
  "agent:stop": (threadId: string) => void
  "agent:respond": (input: {
    threadId: string
    requestId: string
    response: RequestResponse
  }) => void

  "editor:context": (context: EditorContext) => void
}

export interface Events {
  "project:state": ProjectState | null
  "app:toolchain": Toolchain
  "app:settings": AppSettings
  "app:recents": RecentProject[]
  "agent:event": ThreadEvent
  "render:state": RenderState
  "menu:command": MenuCommand
  "editor:command": EditorCommand
}

/** How a reply crosses the bridge, so an error arrives with its own message. */
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string }

export type RequestChannel = keyof Requests
export type EventChannel = keyof Events

export const REQUEST_CHANNELS = [
  "app:bootstrap",
  "app:set-settings",
  "app:check-toolchain",
  "app:open-external",
  "app:reveal",
  "app:choose-folder",
  "project:create",
  "project:open",
  "project:close",
  "project:forget",
  "project:apply",
  "project:undo",
  "project:redo",
  "project:import",
  "project:add-clip",
  "project:waveform",
  "project:filmstrip",
  "project:audio",
  "render:choose-output",
  "render:start",
  "render:cancel",
  "agent:threads",
  "agent:open",
  "agent:delete",
  "agent:attach",
  "agent:detach",
  "agent:send",
  "agent:stop",
  "agent:respond",
  "editor:context",
] as const satisfies readonly RequestChannel[]

export const EVENT_CHANNELS = [
  "project:state",
  "app:toolchain",
  "app:settings",
  "app:recents",
  "agent:event",
  "render:state",
  "menu:command",
  "editor:command",
] as const satisfies readonly EventChannel[]

/** What `window.chop` looks like in the renderer. */
export interface ChopApi {
  invoke<C extends RequestChannel>(
    channel: C,
    ...args: Parameters<Requests[C]>
  ): Promise<ReturnType<Requests[C]>>
  on<C extends EventChannel>(
    channel: C,
    listener: (payload: Events[C]) => void
  ): () => void
  /** Absolute path of a file dropped from Finder. */
  pathForFile(file: File): string
}
