import { readdir, rm } from "node:fs/promises"
import { join } from "node:path"

import type {
  AppSettings,
  Attachment,
  ClaudeStatus,
  EditorCommand,
  EditorContext,
  RequestResponse,
  ThreadEvent,
  ThreadState,
  ThreadSummary,
} from "@shared/types"

import { readJson } from "../files"
import { discardAttachment, isAttachment, stageAttachments } from "./attachments"
import type { ProjectSession } from "../project/session"
import { ThreadController, type StoredThread } from "./thread"

export interface AgentDeps {
  project: ProjectSession
  settings: () => AppSettings
  claude: () => ClaudeStatus
  pluginDir: string
  emit: (event: ThreadEvent) => void
  command: (command: EditorCommand) => void
}

/** The chats that belong to one open project. */
export class AgentManager {
  private readonly threads = new Map<string, ThreadController>()
  private context: EditorContext = { playhead: 0, selection: [], playing: false }

  constructor(private readonly deps: AgentDeps) {}

  private get dir(): string {
    return join(this.deps.project.dir, ".chop", "threads")
  }

  setContext(context: EditorContext): void {
    this.context = context
  }

  private create(stored?: StoredThread): ThreadController {
    const thread = new ThreadController(
      {
        project: this.deps.project,
        settings: this.deps.settings,
        claude: this.deps.claude,
        pluginDir: this.deps.pluginDir,
        emit: this.deps.emit,
        editor: { context: () => this.context, command: this.deps.command },
      },
      stored
    )
    this.threads.set(thread.id, thread)
    return thread
  }

  private async stored(): Promise<StoredThread[]> {
    let names: string[]
    try {
      names = await readdir(this.dir)
    } catch {
      return []
    }
    const threads = await Promise.all(
      names
        .filter((name) => name.endsWith(".json"))
        .map((name) => readJson<StoredThread | null>(join(this.dir, name), null))
    )
    return threads.filter(
      (thread): thread is StoredThread =>
        !!thread && typeof thread.id === "string" && Array.isArray(thread.items)
    )
  }

  async list(): Promise<ThreadSummary[]> {
    const summaries = new Map<string, ThreadSummary>()
    for (const thread of await this.stored()) {
      summaries.set(thread.id, {
        id: thread.id,
        title: thread.title,
        updatedAt: thread.updatedAt,
        running: false,
      })
    }
    // An open thread knows more than its file does.
    for (const thread of this.threads.values()) {
      if (thread.empty) continue
      summaries.set(thread.id, {
        id: thread.id,
        title: thread.state.title,
        updatedAt: thread.state.updatedAt,
        running: thread.busy,
      })
    }
    return [...summaries.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  /** Opens a thread by id, the most recent one, or a new one for "new". */
  async open(id?: string): Promise<ThreadState> {
    if (id === "new") return this.blank().state
    if (id) {
      const live = this.threads.get(id)
      if (live) return live.state
      const stored = (await this.stored()).find((thread) => thread.id === id)
      return (stored ? this.create(stored) : this.blank()).state
    }
    const recent = (await this.list())[0]
    return recent ? this.open(recent.id) : this.blank().state
  }

  /** Reuses an untouched new thread rather than piling them up. */
  private blank(): ThreadController {
    for (const thread of this.threads.values()) {
      if (thread.empty && !thread.busy) return thread
    }
    return this.create()
  }

  async remove(id: string): Promise<ThreadSummary[]> {
    const live = this.threads.get(id)
    if (live) {
      this.threads.delete(id)
      await live.stop().catch(() => {})
      await live.dispose()
    }
    await rm(join(this.dir, `${id}.json`), { force: true })
    return this.list()
  }

  send(threadId: string, text: string, context: EditorContext, attachments: Attachment[] = []): void {
    this.context = context
    // Only Chop's own copies: a message can't point Claude Code at any path it likes.
    const files = attachments
      .filter((file) => typeof file?.path === "string" && isAttachment(file.path))
      .map((file) => ({ name: String(file.name), path: file.path }))
    this.threads.get(threadId)?.send(text, context, files)
  }

  attach(input: { paths: string[]; files: { name: string; data: ArrayBuffer }[] }) {
    return stageAttachments(this.deps.project.dir, input)
  }

  detach(path: string): Promise<void> {
    return discardAttachment(this.deps.project.dir, path)
  }

  stop(threadId: string): Promise<void> {
    return this.threads.get(threadId)?.stop() ?? Promise.resolve()
  }

  respond(threadId: string, requestId: string, response: RequestResponse): void {
    this.threads.get(threadId)?.respond(requestId, response)
  }

  get busy(): boolean {
    return [...this.threads.values()].some((thread) => thread.busy)
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.threads.values()].map((thread) => thread.dispose()))
    this.threads.clear()
  }
}
