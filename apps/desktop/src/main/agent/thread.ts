import { randomUUID } from "node:crypto"
import { join } from "node:path"

import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk"

import type {
  Attachment,
  AppSettings,
  ClaudeStatus,
  EditorContext,
  PendingRequest,
  QueuedMessage,
  Question,
  RequestResponse,
  ThreadEvent,
  ThreadItem,
  ThreadState,
} from "@shared/types"

import { errorMessage, writeJson } from "../files"
import type { ProjectSession } from "../project/session"
import { attachedBlock, editorBlock, SYSTEM_APPEND } from "./prompt"
import { ClaudeSession, type PermissionDecision, type QuestionOutcome, type SessionHost } from "./session"
import { AGENT_SKILLS, AGENT_TOOLS, CHOP_TOOL_NAMES, createChopTools, type EditorBridge } from "./tools"

const RESULT_PREVIEW_CHARS = 6000
const STOP_GRACE_MS = 8000
const SAVE_DELAY_MS = 800

export interface StoredThread {
  id: string
  title: string
  sessionId: string
  /** True once Claude Code has written a transcript for `sessionId`. */
  hasSession: boolean
  createdAt: number
  updatedAt: number
  items: ThreadItem[]
}

export interface ThreadDeps {
  project: ProjectSession
  settings: () => AppSettings
  claude: () => ClaudeStatus
  editor: EditorBridge
  pluginDir: string
  emit: (event: ThreadEvent) => void
}

interface Turn {
  id: string
  startedAt: number
  prompt: string
  stopping: boolean
  /** Set when a resume failed and the turn was restarted on a fresh session. */
  retried: boolean
}

/** Blocks of the assistant message currently streaming in. */
interface StreamState {
  messageId: string
  byIndex: Map<number, { itemId: string; kind: "assistant" | "thinking" | "tool"; json: string }>
}

interface Reconciled {
  text: string[]
  thinking: string[]
  textSeen: number
  thinkingSeen: number
}

type Block = { type: string; [key: string]: unknown }

function stringifyResult(content: unknown): string {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return content == null ? "" : JSON.stringify(content)
  return content
    .map((part: Block) => {
      if (part.type === "text") return String(part.text ?? "")
      if (part.type === "image") return "[image]"
      return `[${part.type}]`
    })
    .join("\n")
}

const ASSISTANT_ERRORS: Record<string, { text: string; action?: "settings" }> = {
  authentication_failed: {
    text: "Claude Code is no longer signed in. Run `claude auth login` in a terminal, then try again.",
    action: "settings",
  },
  oauth_org_not_allowed: {
    text: "Your organization doesn't allow this Claude Code login.",
    action: "settings",
  },
  account_on_hold: { text: "Your Claude account is on hold. Check it at claude.ai." },
  verification_required: { text: "Claude needs you to verify your account at claude.ai before continuing." },
  billing_error: { text: "Claude reported a billing problem with your account." },
  rate_limit: { text: "You've reached your Claude usage limit for now." },
  overloaded: { text: "Claude is overloaded right now. Try again in a moment." },
  model_not_found: {
    text: "The selected model isn't available on your account. Pick another one in the model menu.",
  },
  server_error: { text: "Claude had a server error. Try again in a moment." },
  max_output_tokens: { text: "The reply was cut off because it got too long." },
}

/**
 * One conversation with the agent: its transcript, the Claude Code session
 * behind it, and the bookkeeping that turns the SDK's message stream into
 * the items the chat shows.
 */
export class ThreadController {
  readonly state: ThreadState
  private sessionId: string
  private hasSession: boolean
  private readonly createdAt: number
  private persisted: boolean

  private session: ClaudeSession | null = null
  private sessionKey = ""
  private generation = 0
  private turn: Turn | null = null
  /** Messages typed mid-turn, with the prompt each will send. */
  private queue: { prompt: string; item: QueuedMessage }[] = []
  private stream: StreamState | null = null
  private readonly reconciled = new Map<string, Reconciled>()
  private readonly toolItems = new Map<string, string>()
  private readonly denied = new Set<string>()
  private readonly waiters = new Map<string, (response: RequestResponse) => void>()
  private saveTimer: NodeJS.Timeout | null = null
  private turnClearTimer: NodeJS.Timeout | null = null
  private stopTimer: NodeJS.Timeout | null = null
  private disposed = false

  constructor(
    private readonly deps: ThreadDeps,
    stored?: StoredThread
  ) {
    const now = Date.now()
    this.sessionId = stored?.sessionId ?? randomUUID()
    this.hasSession = stored?.hasSession ?? false
    this.createdAt = stored?.createdAt ?? now
    this.persisted = !!stored
    this.state = {
      id: stored?.id ?? randomUUID(),
      title: stored?.title ?? "New chat",
      status: "idle",
      activity: null,
      // Whatever was in flight when the app last closed never finished.
      items: (stored?.items ?? []).map((item): ThreadItem => {
        if (item.kind === "assistant" || item.kind === "thinking") return { ...item, streaming: false }
        if (item.kind === "tool" && item.status === "running") {
          return { ...item, status: "error", result: item.result ?? "Interrupted when Chop closed." }
        }
        return item
      }),
      requests: [],
      queued: [],
      updatedAt: stored?.updatedAt ?? now,
    }
    for (const item of this.state.items) {
      if (item.kind === "tool") this.toolItems.set(item.toolUseId, item.id)
    }
  }

  get id(): string {
    return this.state.id
  }

  get busy(): boolean {
    return this.state.status !== "idle"
  }

  get empty(): boolean {
    return this.state.items.length === 0
  }

  get filePath(): string {
    return join(this.deps.project.dir, ".chop", "threads", `${this.state.id}.json`)
  }

  /* ---------------------------------------------------------------- */
  /* Items                                                             */
  /* ---------------------------------------------------------------- */

  private find(id: string): ThreadItem | undefined {
    for (let i = this.state.items.length - 1; i >= 0; i--) {
      if (this.state.items[i]!.id === id) return this.state.items[i]
    }
    return undefined
  }

  private put(item: ThreadItem): void {
    const index = this.state.items.findIndex((existing) => existing.id === item.id)
    if (index >= 0) this.state.items[index] = item
    else this.state.items.push(item)
    this.state.updatedAt = Date.now()
    this.deps.emit({ type: "item", threadId: this.state.id, item })
    this.saveSoon()
  }

  private notice(level: "info" | "warning" | "error", text: string, action?: "settings"): void {
    this.put({ id: randomUUID(), kind: "notice", level, text, ...(action ? { action } : {}) })
  }

  private meta(): void {
    this.state.queued = this.queue.map((entry) => entry.item)
    this.deps.emit({
      type: "meta",
      threadId: this.state.id,
      status: this.state.status,
      activity: this.state.activity,
      requests: this.state.requests,
      title: this.state.title,
      queued: this.state.queued,
    })
  }

  private saveSoon(): void {
    if (this.disposed || this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      void this.save()
    }, SAVE_DELAY_MS)
  }

  async save(): Promise<void> {
    if (this.empty) return
    const stored: StoredThread = {
      id: this.state.id,
      title: this.state.title,
      sessionId: this.sessionId,
      hasSession: this.hasSession,
      createdAt: this.createdAt,
      updatedAt: this.state.updatedAt,
      items: this.state.items,
    }
    this.persisted = true
    await writeJson(this.filePath, stored).catch(() => {})
  }

  /* ---------------------------------------------------------------- */
  /* Sending                                                           */
  /* ---------------------------------------------------------------- */

  send(text: string, context: EditorContext, attachments: Attachment[] = []): void {
    const trimmed = text.trim()
    if (!trimmed && attachments.length === 0) return
    const composition = this.deps.project.currentComposition
    const block = editorBlock(context, composition)
    if (!this.state.items.some((item) => item.kind === "user")) {
      this.state.title = (trimmed || attachments.map((file) => file.name).join(", ")).replace(/\s+/g, " ").slice(0, 60)
    }
    const item: QueuedMessage = {
      id: randomUUID(),
      kind: "user",
      text: trimmed,
      context: describeContext(context),
      at: Date.now(),
      ...(attachments.length > 0 ? { attachments } : {}),
    }
    // What the person said, with what they attached to it.
    const said = [attachedBlock(attachments), trimmed].filter(Boolean).join("\n\n")
    const prompt = `${block}\n\n${said}`
    if (this.turn && this.waiters.size > 0) {
      // Chop is waiting on an answer. A message typed now is the answer: it
      // turns the request down and tells Chop what to do instead.
      this.put(item)
      for (const id of [...this.waiters.keys()]) this.respond(id, { kind: "cancel", feedback: said })
      return
    }
    if (this.turn) {
      // Held back until its turn: put in the thread now, it would land in
      // the middle of the work it didn't ask for.
      this.queue.push({ prompt, item })
      this.meta()
      return
    }
    this.put(item)
    this.startTurn(prompt, false)
  }

  private startTurn(prompt: string, retried: boolean): void {
    const claude = this.deps.claude()
    if (claude.state !== "ready") {
      const reason =
        claude.state === "checking"
          ? "Chop is still checking for Claude Code. Try again in a moment."
          : claude.message
      this.notice("error", reason, "settings")
      this.meta()
      return
    }
    const settings = this.deps.settings()
    if (this.turnClearTimer) clearTimeout(this.turnClearTimer)
    this.turn = { id: randomUUID(), startedAt: Date.now(), prompt, stopping: false, retried }
    this.deps.project.setAgentTurn(this.turn.id)
    this.state.status = "starting"
    this.state.activity = null
    this.meta()

    try {
      const key = [claude.path, settings.permission, settings.model ?? "", settings.effort ?? ""].join("|")
      if (!this.session?.alive || this.sessionKey !== key) {
        this.session?.close()
        this.generation += 1
        this.sessionKey = key
        this.session = new ClaudeSession(
          {
            executable: claude.path,
            version: claude.version,
            cwd: this.deps.project.dir,
            sessionId: this.sessionId,
            resume: this.hasSession,
            title: this.state.title,
            model: settings.model,
            effort: settings.effort,
            permission: settings.permission,
            systemAppend: SYSTEM_APPEND,
            pluginDir: this.deps.pluginDir,
            tools: AGENT_TOOLS,
            skills: AGENT_SKILLS,
            mcpServers: { chop: createChopTools(this.deps.project, this.deps.editor) },
            trustedTools: [...CHOP_TOOL_NAMES, "Skill"],
            allowedTools: [
              "Bash(hyperframes:*)",
              "Bash(ffprobe:*)",
              // The skill's reference files live outside the project.
              `Read(/${this.deps.pluginDir}/**)`,
            ],
          },
          this.hostFor(this.generation)
        )
      }
      this.session.send(prompt)
    } catch (error) {
      this.session = null
      this.notice("error", `Claude Code couldn't start: ${errorMessage(error)}`, "settings")
      this.endTurn({ stopped: false, quiet: true })
    }
  }

  private hostFor(generation: number): SessionHost {
    const current = (): boolean => generation === this.generation && !this.disposed
    return {
      onMessage: (message) => {
        if (current()) this.handle(message)
      },
      onExit: (exit) => {
        if (current()) this.onExit(exit)
      },
      requestPermission: (request) =>
        current()
          ? this.ask<PermissionDecision>(
              {
                id: request.toolUseId || randomUUID(),
                kind: "permission",
                toolName: request.toolName,
                input: request.input,
                reason: request.reason,
              },
              request.signal,
              (response) => {
                if (response.kind === "cancel" && response.feedback) {
                  this.denied.add(request.toolUseId)
                  return { decision: "deny", feedback: response.feedback }
                }
                if (response.kind !== "permission") return { decision: "cancel" }
                if (response.decision === "deny") {
                  this.denied.add(request.toolUseId)
                  return { decision: "deny", ...(response.feedback ? { feedback: response.feedback } : {}) }
                }
                return { decision: response.decision }
              }
            )
          : Promise.resolve({ decision: "cancel" }),
      askQuestions: (request) =>
        current()
          ? this.ask<QuestionOutcome>(
              {
                id: request.toolUseId || randomUUID(),
                kind: "question",
                questions: sanitizeQuestions(request.questions),
              },
              request.signal,
              (response) =>
                response.kind === "question"
                  ? { answers: response.answers }
                  : { answers: null, feedback: response.kind === "cancel" ? (response.feedback ?? null) : null }
            )
          : Promise.resolve({ answers: null, feedback: null }),
    }
  }

  private ask<T>(
    request: PendingRequest,
    signal: AbortSignal,
    map: (response: RequestResponse) => T
  ): Promise<T> {
    return new Promise<T>((resolve) => {
      this.state.requests = [...this.state.requests.filter((r) => r.id !== request.id), request]
      this.waiters.set(request.id, (response) => resolve(map(response)))
      this.meta()
      // Claude Code withdraws a request when the turn is interrupted.
      signal.addEventListener("abort", () => this.respond(request.id, { kind: "cancel" }), { once: true })
    })
  }

  respond(requestId: string, response: RequestResponse): void {
    const waiter = this.waiters.get(requestId)
    if (!waiter) return
    this.waiters.delete(requestId)
    this.state.requests = this.state.requests.filter((request) => request.id !== requestId)
    this.meta()
    waiter(response)
  }

  private cancelRequests(): void {
    for (const id of [...this.waiters.keys()]) this.respond(id, { kind: "cancel" })
  }

  /* ---------------------------------------------------------------- */
  /* Stopping                                                          */
  /* ---------------------------------------------------------------- */

  async stop(): Promise<void> {
    const turn = this.turn
    if (!turn || turn.stopping) return
    turn.stopping = true
    this.state.status = "stopping"
    this.handBack()
    this.meta()
    this.cancelRequests()
    const session = this.session
    // If Claude Code doesn't wind the turn down in time, end the process.
    // The transcript is on disk, so the next message resumes it.
    this.stopTimer = setTimeout(() => {
      if (this.turn !== turn) return
      if (this.session === session) {
        session?.close()
        this.session = null
      }
      this.endTurn({ stopped: true })
    }, STOP_GRACE_MS)
    try {
      await session?.interrupt()
    } catch {
      // The timer above covers a process that can't be interrupted.
    }
  }

  /** A stop leaves queued messages unsent; nothing typed is lost, it goes back into the message box. */
  private handBack(): void {
    if (this.queue.length === 0) return
    const messages = this.queue.map((entry) => entry.item)
    this.queue = []
    this.deps.emit({ type: "unsent", threadId: this.state.id, messages })
  }

  private onExit(exit: { expected: boolean; error: Error | null; stderr: string }): void {
    this.session = null
    const turn = this.turn
    if (exit.expected || !turn) return
    if (turn.stopping) {
      this.endTurn({ stopped: true })
      return
    }
    const detail = `${exit.error?.message ?? ""}\n${exit.stderr}`
    if (/No conversation found with session ID/i.test(detail) && !turn.retried) {
      // The transcript Chop meant to resume is gone (cleared, or the app
      // closed before Claude Code wrote it). Start over on a fresh session.
      this.sessionId = randomUUID()
      this.hasSession = false
      this.notice(
        "warning",
        "The earlier Claude session couldn't be found, so this continues in a new one. Claude won't remember the conversation above."
      )
      this.turn = null
      this.startTurn(turn.prompt, true)
      return
    }
    const hint = exit.stderr.trim().split("\n").filter(Boolean).at(-1)
    this.notice(
      "error",
      `Claude Code stopped unexpectedly.${hint ? ` ${hint.slice(0, 300)}` : exit.error ? ` ${exit.error.message}` : ""}`
    )
    this.endTurn({ stopped: false, quiet: true })
  }

  private endTurn(options: { stopped: boolean; quiet?: boolean }): void {
    const turn = this.turn
    if (!turn) return
    this.turn = null
    if (this.stopTimer) clearTimeout(this.stopTimer)
    this.stopTimer = null
    this.stream = null
    this.cancelRequests()
    for (const item of this.state.items) {
      if ((item.kind === "assistant" || item.kind === "thinking") && item.streaming) {
        this.put({ ...item, streaming: false })
      } else if (item.kind === "tool" && item.status === "running") {
        this.put({
          ...item,
          status: options.stopped ? "error" : "done",
          result: item.result ?? (options.stopped ? "Stopped." : null),
        })
      }
    }
    if (!options.quiet) {
      this.put({
        id: randomUUID(),
        kind: "turn",
        seconds: Math.max(1, Math.round((Date.now() - turn.startedAt) / 1000)),
        stopped: options.stopped,
      })
    }
    this.state.status = "idle"
    this.state.activity = null
    // File events for the turn's last write may still be on their way.
    this.turnClearTimer = setTimeout(() => {
      if (!this.turn) this.deps.project.setAgentTurn(null)
    }, 700)
    if (options.stopped && this.queue.length > 0) this.handBack()
    const next = this.queue.shift()
    if (next) this.put(next.item)
    this.meta()
    void this.save()
    if (next) this.startTurn(next.prompt, false)
  }

  /* ---------------------------------------------------------------- */
  /* The SDK message stream                                            */
  /* ---------------------------------------------------------------- */

  private handle(message: SDKMessage): void {
    if (!this.turn) return
    if (this.state.status === "starting") {
      this.state.status = "running"
      this.meta()
    }
    switch (message.type) {
      case "system":
        this.onSystem(message as SDKMessage & { subtype: string })
        return
      case "stream_event":
        // Only the main conversation is shown; a subagent's stream is noise.
        if (message.parent_tool_use_id === null) this.onStream(message.event as unknown as Block)
        return
      case "assistant":
        if (message.parent_tool_use_id === null) this.onAssistant(message)
        return
      case "user":
        if (message.parent_tool_use_id === null) this.onToolResults(message.message.content)
        return
      case "rate_limit_event": {
        const info = message.rate_limit_info
        if (info.status === "rejected") {
          const when = info.resetsAt ? ` It resets at ${formatClock(info.resetsAt)}.` : ""
          this.notice("warning", `You've reached your Claude usage limit.${when}`)
        }
        return
      }
      case "result":
        this.onResult(message)
        return
      default:
        return
    }
  }

  private onSystem(message: { subtype: string; [key: string]: unknown }): void {
    let activity = this.state.activity
    if (message.subtype === "status") {
      activity = message.status === "compacting" ? "Making room in the conversation" : null
    } else if (message.subtype === "api_retry") {
      activity = `Retrying (attempt ${String(message.attempt)} of ${String(message.max_retries)})`
    } else if (message.subtype === "compact_boundary") {
      this.notice("info", "Earlier parts of this conversation were summarized to make room.")
      activity = null
    } else {
      return
    }
    if (activity !== this.state.activity) {
      this.state.activity = activity
      this.meta()
    }
  }

  private onStream(event: Block): void {
    if (event.type === "message_start") {
      const id = String((event.message as { id?: string } | undefined)?.id ?? randomUUID())
      this.stream = { messageId: id, byIndex: new Map() }
      if (this.state.activity) {
        this.state.activity = null
        this.meta()
      }
      return
    }
    const stream = this.stream
    if (!stream) return
    const index = Number(event.index)

    if (event.type === "content_block_start") {
      const block = (event.content_block ?? {}) as Block
      const itemId = `${stream.messageId}:${index}`
      const record = this.record(stream.messageId)
      if (block.type === "text") {
        stream.byIndex.set(index, { itemId, kind: "assistant", json: "" })
        record.text.push(itemId)
        this.put({ id: itemId, kind: "assistant", text: String(block.text ?? ""), streaming: true })
      } else if (block.type === "thinking") {
        stream.byIndex.set(index, { itemId, kind: "thinking", json: "" })
        record.thinking.push(itemId)
        this.put({ id: itemId, kind: "thinking", text: String(block.thinking ?? ""), streaming: true })
      } else if (block.type === "tool_use") {
        const toolUseId = String(block.id)
        stream.byIndex.set(index, { itemId, kind: "tool", json: "" })
        this.toolItems.set(toolUseId, itemId)
        this.put({
          id: itemId,
          kind: "tool",
          toolUseId,
          name: String(block.name),
          input: {},
          status: "running",
          result: null,
        })
      }
      return
    }

    const entry = stream.byIndex.get(index)
    if (!entry) return

    if (event.type === "content_block_delta") {
      const delta = (event.delta ?? {}) as Block
      if (delta.type === "input_json_delta") {
        entry.json += String(delta.partial_json ?? "")
        return
      }
      const piece =
        delta.type === "text_delta"
          ? String(delta.text ?? "")
          : delta.type === "thinking_delta"
            ? String(delta.thinking ?? "")
            : ""
      if (!piece) return
      const item = this.find(entry.itemId)
      if (!item || (item.kind !== "assistant" && item.kind !== "thinking")) return
      item.text += piece
      this.state.updatedAt = Date.now()
      this.deps.emit({ type: "delta", threadId: this.state.id, itemId: item.id, text: piece })
      return
    }

    if (event.type === "content_block_stop") {
      const item = this.find(entry.itemId)
      if (!item) return
      if (item.kind === "assistant" || item.kind === "thinking") {
        this.put({ ...item, streaming: false })
      } else if (item.kind === "tool" && entry.json) {
        try {
          this.put({ ...item, input: JSON.parse(entry.json) as Record<string, unknown> })
        } catch {
          // The complete input arrives with the assistant message.
        }
      }
    }
  }

  private record(messageId: string): Reconciled {
    let record = this.reconciled.get(messageId)
    if (!record) {
      record = { text: [], thinking: [], textSeen: 0, thinkingSeen: 0 }
      this.reconciled.set(messageId, record)
    }
    return record
  }

  /**
   * The finished form of what was just streamed. Blocks are matched to the
   * streamed items in order, so text is replaced with its final version
   * rather than shown twice; anything that never streamed is added.
   */
  private onAssistant(message: Extract<SDKMessage, { type: "assistant" }>): void {
    this.hasSession = true
    const id = String(message.message.id ?? randomUUID())
    const record = this.record(id)
    for (const block of (message.message.content ?? []) as unknown as Block[]) {
      if (block.type === "text") {
        const text = String(block.text ?? "")
        const itemId = record.text[record.textSeen] ?? `${id}:t${record.textSeen}`
        record.textSeen += 1
        if (text.trim()) this.put({ id: itemId, kind: "assistant", text, streaming: false })
      } else if (block.type === "thinking") {
        const text = String(block.thinking ?? "")
        const itemId = record.thinking[record.thinkingSeen] ?? `${id}:k${record.thinkingSeen}`
        record.thinkingSeen += 1
        if (text.trim()) this.put({ id: itemId, kind: "thinking", text, streaming: false })
      } else if (block.type === "tool_use") {
        const toolUseId = String(block.id)
        const itemId = this.toolItems.get(toolUseId) ?? `${id}:u${toolUseId}`
        this.toolItems.set(toolUseId, itemId)
        const existing = this.find(itemId)
        this.put({
          id: itemId,
          kind: "tool",
          toolUseId,
          name: String(block.name),
          input: (block.input ?? {}) as Record<string, unknown>,
          status: existing?.kind === "tool" ? existing.status : "running",
          result: existing?.kind === "tool" ? existing.result : null,
        })
      }
    }
    if (message.error) {
      const known = ASSISTANT_ERRORS[message.error]
      if (known) this.notice("error", known.text, known.action)
    }
  }

  private onToolResults(content: unknown): void {
    if (!Array.isArray(content)) return
    for (const block of content as Block[]) {
      if (block.type !== "tool_result") continue
      const toolUseId = String(block.tool_use_id)
      const itemId = this.toolItems.get(toolUseId)
      const item = itemId ? this.find(itemId) : undefined
      if (!item || item.kind !== "tool") continue
      const output = stringifyResult(block.content)
      this.put({
        ...item,
        status: this.denied.has(toolUseId) ? "denied" : block.is_error ? "error" : "done",
        result:
          output.length > RESULT_PREVIEW_CHARS
            ? `${output.slice(0, RESULT_PREVIEW_CHARS)}\n… (${output.length - RESULT_PREVIEW_CHARS} more characters)`
            : output,
      })
    }
  }

  private onResult(message: Extract<SDKMessage, { type: "result" }>): void {
    const turn = this.turn
    if (!turn) return
    this.hasSession = true
    const reason = "terminal_reason" in message ? message.terminal_reason : undefined
    const stopped = turn.stopping || reason === "aborted_streaming" || reason === "aborted_tools"
    if (!stopped && (message.is_error || message.subtype !== "success")) {
      const last = this.state.items.at(-1)
      const alreadyExplained = last?.kind === "notice" && last.level !== "info"
      if (!alreadyExplained) this.notice("error", describeFailure(message))
    }
    this.endTurn({ stopped })
  }

  /* ---------------------------------------------------------------- */
  /* Lifecycle                                                         */
  /* ---------------------------------------------------------------- */

  /** Ends the Claude process, for a settings change or when the project closes. */
  async dispose(): Promise<void> {
    this.disposed = true
    if (this.saveTimer) clearTimeout(this.saveTimer)
    if (this.stopTimer) clearTimeout(this.stopTimer)
    if (this.turnClearTimer) clearTimeout(this.turnClearTimer)
    this.cancelRequests()
    this.session?.close()
    this.session = null
    if (this.turn) {
      this.turn = null
      this.deps.project.setAgentTurn(null)
    }
    await this.save()
  }

  get wasPersisted(): boolean {
    return this.persisted
  }
}

function sanitizeQuestions(questions: Question[]): Question[] {
  return questions
    .filter((q) => q && typeof q.question === "string")
    .map((q) => ({
      question: q.question,
      header: typeof q.header === "string" ? q.header : "",
      multiSelect: q.multiSelect === true,
      options: Array.isArray(q.options)
        ? q.options
            .filter((option) => option && typeof option.label === "string")
            .map((option) => ({
              label: option.label,
              description: typeof option.description === "string" ? option.description : "",
            }))
        : [],
    }))
}

function describeContext(context: EditorContext): string | null {
  const count = context.selection.length
  if (count === 0) return null
  return count === 1 ? `#${context.selection[0]}` : `${count} clips`
}

function formatClock(epochSeconds: number): string {
  const date = new Date(epochSeconds * 1000)
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

function describeFailure(message: Extract<SDKMessage, { type: "result" }>): string {
  if ("api_error_status" in message && message.api_error_status === 429) {
    return "You've reached your Claude usage limit for now. Try again once it resets."
  }
  if (message.subtype === "error_max_turns") {
    return "Claude stopped after taking the most steps allowed in one turn. Say “continue” to keep going."
  }
  if (message.subtype === "success") {
    return message.result?.trim() || "Claude ran into a problem and stopped."
  }
  const errors = "errors" in message && Array.isArray(message.errors) ? message.errors : []
  const first = errors.find((error) => typeof error === "string" && error.trim())
  return first ? String(first).slice(0, 400) : "Claude ran into a problem and stopped."
}
