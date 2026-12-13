import { EventEmitter } from "node:events"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { basename, join, relative, sep } from "node:path"

import {
  applyOps,
  buildClipHtml,
  firstFreeTrack,
  nearestFreeStart,
  nextZIndex,
  parseComposition,
  quantize,
  uniqueId,
  type Composition,
  type EditOp,
} from "@workspace/composition"
import { watch, type FSWatcher } from "chokidar"

import type {
  AddClipRequest,
  ApplyOpsResult,
  AudioTrack,
  ChangeSource,
  Filmstrip,
  MediaAsset,
  ProjectState,
  Waveform,
} from "@shared/types"

import { readJson, writeAtomic } from "../files"
import type { PreviewServer } from "../previewServer"
import { MediaLibrary } from "./media"
import { refreshProjectGuides } from "./template"

const HISTORY_LIMIT = 200
const IMAGE_CLIP_SECONDS = 5
const FALLBACK_CLIP_SECONDS = 5
const IGNORED_DIRS = new Set([".chop", ".git", ".hyperframes", ".waveform-cache", ".media", "node_modules", "renders"])

interface HistoryEntry {
  html: string
  label: string
  /** Edits from one agent turn collapse into a single step. */
  turn: string | null
}

export interface ProjectEvents {
  state: [ProjectState]
}

/**
 * One open project: the composition file, its undo history, its media, and a
 * watcher that notices when anything else (the agent, another editor) changes
 * the folder.
 *
 * `index.html` on disk is the truth. This class holds the last content it saw,
 * and every change, whoever made it, goes through `commit` so that the
 * timeline, the preview and the undo stack can never disagree.
 */
export class ProjectSession extends EventEmitter<ProjectEvents> {
  readonly dir: string
  readonly name: string
  readonly media: MediaLibrary
  private html = ""
  private composition: Composition = { root: null, clips: [], duration: 0, maxTrack: -1, issues: [] }
  private assets: MediaAsset[] = []
  private revision = 0
  private lastChange: ChangeSource = "load"
  private undoStack: HistoryEntry[] = []
  private redoStack: HistoryEntry[] = []
  private watcher: FSWatcher | null = null
  private mount: { token: string; baseUrl: string }
  private agentTurn: string | null = null
  private scanTimer: NodeJS.Timeout | null = null
  private closed = false
  /** Serializes writes so two edits can't interleave their read and write. */
  private queue: Promise<unknown> = Promise.resolve()

  private constructor(dir: string, name: string, private readonly server: PreviewServer) {
    super()
    this.dir = dir
    this.name = name
    this.media = new MediaLibrary(dir)
    this.mount = server.mount(dir)
  }

  static async open(dir: string, server: PreviewServer): Promise<ProjectSession> {
    const entry = join(dir, "index.html")
    if (!existsSync(entry)) {
      throw new Error("That folder isn't a Chop project: it has no index.html.")
    }
    const meta = await readJson<{ name?: string }>(join(dir, "meta.json"), {})
    const name = typeof meta.name === "string" && meta.name.trim() ? meta.name.trim() : basename(dir)
    await refreshProjectGuides(dir).catch(() => [])
    const session = new ProjectSession(dir, name, server)
    session.assets = await session.media.scan()
    session.html = await readFile(entry, "utf8")
    session.reparse()
    session.startWatching()
    return session
  }

  get entryPath(): string {
    return join(this.dir, "index.html")
  }

  get baseUrl(): string {
    return this.mount.baseUrl
  }

  get currentComposition(): Composition {
    return this.composition
  }

  get currentAssets(): MediaAsset[] {
    return this.assets
  }

  /** Marks the start or end of an agent turn, so its edits undo as one step. */
  setAgentTurn(turn: string | null): void {
    this.agentTurn = turn
  }

  state(): ProjectState {
    return {
      path: this.dir,
      name: this.name,
      baseUrl: this.mount.baseUrl,
      revision: this.revision,
      composition: this.composition,
      media: this.assets,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: this.undoStack.at(-1)?.label ?? null,
      redoLabel: this.redoStack.at(-1)?.label ?? null,
      lastChange: this.lastChange,
    }
  }

  private mediaDurations(): Record<string, number> {
    const durations: Record<string, number> = {}
    for (const asset of this.assets) {
      if (asset.duration === null) continue
      durations[asset.path] = asset.duration
      durations[`./${asset.path}`] = asset.duration
    }
    return durations
  }

  private reparse(): void {
    this.composition = parseComposition(this.html, { mediaDurations: this.mediaDurations() })
  }

  private publish(source: ChangeSource): void {
    if (this.closed) return
    this.revision += 1
    this.lastChange = source
    this.emit("state", this.state())
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work)
    this.queue = next.catch(() => {})
    return next
  }

  /** Adopts new composition source, recording the old one for undo. */
  private adopt(html: string, label: string, source: ChangeSource): void {
    if (html === this.html) return
    const turn = source === "agent" ? this.agentTurn : null
    const top = this.undoStack.at(-1)
    if (!(turn !== null && top?.turn === turn)) {
      this.undoStack.push({ html: this.html, label, turn })
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift()
    }
    this.redoStack = []
    this.html = html
    this.reparse()
    this.publish(source)
  }

  /** Applies timeline edits and writes the result. */
  apply(ops: EditOp[], label: string): Promise<ApplyOpsResult> {
    return this.enqueue(async () => {
      const result = applyOps(this.html, ops, { mediaDurations: this.mediaDurations() })
      if (result.changed) {
        await writeAtomic(this.entryPath, result.html)
        this.adopt(result.html, label, "user")
      }
      return { failures: result.failures, createdIds: result.createdIds }
    })
  }

  undo(): Promise<void> {
    return this.step(this.undoStack, this.redoStack, "undo")
  }

  redo(): Promise<void> {
    return this.step(this.redoStack, this.undoStack, "redo")
  }

  private step(from: HistoryEntry[], to: HistoryEntry[], source: ChangeSource): Promise<void> {
    return this.enqueue(async () => {
      const entry = from.pop()
      if (!entry) return
      to.push({ html: this.html, label: entry.label, turn: null })
      await writeAtomic(this.entryPath, entry.html)
      this.html = entry.html
      this.reparse()
      this.publish(source)
    })
  }

  /** Copies files into the project and returns the assets they became. */
  async importMedia(paths: string[]): Promise<{ assets: MediaAsset[]; skipped: string[] }> {
    const { imported, skipped } = await this.media.import(paths)
    await this.rescan()
    const wanted = new Set(imported)
    return { assets: this.assets.filter((asset) => wanted.has(asset.path)), skipped }
  }

  /** Puts a media file on the timeline as a new clip. */
  addClip(request: AddClipRequest): Promise<ApplyOpsResult> {
    const asset = this.assets.find((candidate) => candidate.path === request.assetPath)
    if (!asset) {
      return Promise.resolve({
        createdIds: [],
        failures: [{ op: { type: "insert", html: "" }, reason: "That file is no longer in the project." }],
      })
    }
    const { composition } = this
    const fps = composition.root?.fps ?? 30
    const duration =
      asset.kind === "image" ? IMAGE_CLIP_SECONDS : (asset.duration ?? FALLBACK_CLIP_SECONDS)
    const wanted = quantize(Math.max(0, request.start), fps)
    let track: number
    let start: number
    if (request.track === undefined) {
      start = wanted
      track = firstFreeTrack(composition.clips, start, start + duration)
    } else {
      track = Math.max(0, Math.round(request.track))
      start = nearestFreeStart(composition.clips, track, wanted, duration, new Set())
    }
    const taken = new Set(composition.clips.map((clip) => clip.id).filter(Boolean))
    const id = uniqueId(taken, basename(asset.name).replace(/\.[^.]+$/, ""))
    const html = buildClipHtml({
      kind: asset.kind,
      id,
      src: asset.path,
      start,
      duration,
      track,
      hasAudio: asset.hasAudio,
      ...(asset.kind === "audio" ? {} : { zIndex: nextZIndex(this.html) }),
    })
    return this.apply([{ type: "insert", html }], `Add ${asset.name}`)
  }

  waveform(assetPath: string): Promise<Waveform | null> {
    return this.media.waveform(assetPath)
  }

  filmstrip(assetPath: string): Promise<Filmstrip | null> {
    return this.media.filmstrip(assetPath, this.mount.baseUrl)
  }

  audio(assetPath: string): Promise<AudioTrack | null> {
    return this.media.audio(assetPath, this.mount.baseUrl)
  }

  private async rescan(): Promise<void> {
    const assets = await this.media.scan()
    if (this.closed) return
    const changed = JSON.stringify(assets) !== JSON.stringify(this.assets)
    this.assets = assets
    if (changed) {
      // Durations feed clip lengths, so the timeline may shift too.
      this.reparse()
      this.publish(this.lastChange === "load" ? "load" : "external")
    }
  }

  private startWatching(): void {
    this.watcher = watch(this.dir, {
      ignoreInitial: true,
      depth: 5,
      ignored: (path) => {
        const inside = relative(this.dir, path)
        return inside.split(sep).some((part) => IGNORED_DIRS.has(part))
      },
      // Waits for a large copy to finish before reporting the file.
      awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 },
    })
    const onFile = (path: string): void => {
      const inside = relative(this.dir, path).split(sep).join("/")
      if (inside === "index.html") {
        void this.readEntry()
      } else if (inside.startsWith("assets/") || inside.startsWith("generated/")) {
        if (this.scanTimer) clearTimeout(this.scanTimer)
        this.scanTimer = setTimeout(() => void this.rescan(), 250)
        // The preview may be showing this file.
        this.publishSoon()
      } else if (/\.(html?|css|js|mjs|json|svg)$/i.test(inside)) {
        // A scene file, stylesheet or script the composition loads.
        this.publishSoon()
      }
    }
    this.watcher.on("add", onFile).on("change", onFile).on("unlink", onFile)
    this.watcher.on("error", () => {})
  }

  private publishTimer: NodeJS.Timeout | null = null

  private publishSoon(): void {
    if (this.publishTimer) return
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null
      this.publish(this.agentTurn ? "agent" : "external")
    }, 200)
  }

  /** Picks up a change to index.html that Chop did not write itself. */
  private readEntry(): Promise<void> {
    return this.enqueue(async () => {
      let html: string
      try {
        html = await readFile(this.entryPath, "utf8")
      } catch {
        // Deleted or mid-rename; the next event will bring the new content.
        return
      }
      if (html === this.html) return
      const byAgent = this.agentTurn !== null
      this.adopt(html, byAgent ? "Chop's edit" : "Outside edit", byAgent ? "agent" : "external")
    })
  }

  async close(): Promise<void> {
    this.closed = true
    if (this.scanTimer) clearTimeout(this.scanTimer)
    if (this.publishTimer) clearTimeout(this.publishTimer)
    this.server.unmount(this.mount.token)
    await this.watcher?.close().catch(() => {})
    this.removeAllListeners()
  }
}
