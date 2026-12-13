import {
  query,
  type CanUseTool,
  type McpServerConfig,
  type Options,
  type PermissionMode,
  type PermissionResult,
  type Query,
  type SDKMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk"

import type { PermissionLevel, Question } from "@shared/types"

import { claudeEnv, readSignInSettings, settingsDelivery } from "./env"

export type PermissionDecision =
  | { decision: "allow" }
  | { decision: "allow-session" }
  | { decision: "deny"; feedback?: string }
  | { decision: "cancel" }

export interface SessionHost {
  onMessage(message: SDKMessage): void
  /** The process ended. `expected` is true when Chop closed it on purpose. */
  onExit(exit: { expected: boolean; error: Error | null; stderr: string }): void
  requestPermission(request: {
    toolUseId: string
    toolName: string
    input: Record<string, unknown>
    reason: string | null
    signal: AbortSignal
  }): Promise<PermissionDecision>
  askQuestions(request: {
    toolUseId: string
    questions: Question[]
    signal: AbortSignal
  }): Promise<QuestionOutcome>
}

export type QuestionOutcome =
  | { answers: Record<string, string> }
  /** Dismissed, perhaps with something the person typed instead of answering. */
  | { answers: null; feedback: string | null }

export interface SessionConfig {
  executable: string
  /** What `claude --version` printed. */
  version: string
  cwd: string
  sessionId: string
  /** True once Claude Code has a transcript for `sessionId` on disk. */
  resume: boolean
  title: string
  model: string | null
  effort: string | null
  permission: PermissionLevel
  systemAppend: string
  pluginDir: string
  /** The built-in Claude Code tools the agent gets. */
  tools: string[]
  /** The skills it may load, as `plugin:skill`. */
  skills: string[]
  mcpServers: Record<string, McpServerConfig>
  /** Permission rules Claude Code applies itself, such as `Bash(hyperframes:*)`. */
  allowedTools: string[]
  /** Whole tools that never need asking about: Chop's own, and reading skills. */
  trustedTools: string[]
}

const MODES: Record<PermissionLevel, PermissionMode> = {
  ask: "default",
  edit: "acceptEdits",
  full: "bypassPermissions",
}

const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"])

/**
 * One running `claude` process, driven through the Claude Agent SDK the way
 * T3 Code drives it:
 *
 * - The SDK is pointed at the user's own Claude Code binary and login, but
 *   not at the rest of their setup. Their settings files, hooks, plugins,
 *   MCP servers, connectors and skills belong to their own work; loaded here
 *   they cost the editor tens of thousands of tokens a request and put tools
 *   like email and paid generation within reach of a video edit. The agent
 *   gets Chop's skill, Chop's tools and the built-in tools it needs, plus the
 *   few settings that decide how Claude Code signs in.
 * - The prompt is an open stream. Each user message is pushed onto it, and
 *   the process stays alive between turns.
 * - Every tool call Claude Code wants approval for arrives at `canUseTool`
 *   and waits there for the person to answer in Chop.
 */
export class ClaudeSession {
  private readonly pending: SDKUserMessage[] = []
  private wake: (() => void) | null = null
  private ended = false
  private stderr = ""
  private readonly handle: Query

  constructor(
    readonly config: SessionConfig,
    private readonly host: SessionHost
  ) {
    const mode = MODES[config.permission]
    const options: Options = {
      pathToClaudeCodeExecutable: config.executable,
      cwd: config.cwd,
      env: claudeEnv(),
      ...(config.model ? { model: config.model } : {}),
      ...(config.effort && EFFORTS.has(config.effort)
        ? { effort: config.effort as NonNullable<Options["effort"]> }
        : {}),
      permissionMode: mode,
      ...(mode === "bypassPermissions" ? { allowDangerouslySkipPermissions: true } : {}),
      // A session id can be claimed once; after that it has to be resumed.
      ...(config.resume ? { resume: config.sessionId } : { sessionId: config.sessionId }),
      // Naming the session here saves Claude Code a request to title it.
      title: config.title,
      includePartialMessages: true,
      tools: config.tools,
      systemPrompt: { type: "preset", preset: "claude_code", append: config.systemAppend },
      thinking: { type: "adaptive", display: "summarized" },
      // No settings files at all ("SDK isolation"): only what Chop passes.
      settingSources: [],
      settings: {
        ...readSignInSettings(),
        showThinkingSummaries: true,
        // Chop keeps the conversation; a memory folder the person never sees
        // in Chop would steer later threads without them knowing.
        autoMemoryEnabled: false,
      },
      settingsDelivery: settingsDelivery(config.version),
      mcpServers: config.mcpServers,
      strictMcpConfig: true,
      plugins: [{ type: "local", path: config.pluginDir }],
      skills: config.skills,
      allowedTools: config.allowedTools,
      canUseTool: this.canUseTool,
      stderr: (data) => {
        this.stderr = (this.stderr + data).slice(-4000)
      },
    }
    this.handle = query({ prompt: this.prompts(), options })
    void this.read()
  }

  /** Stays open for the life of the process; a turn is one message pushed here. */
  private async *prompts(): AsyncGenerator<SDKUserMessage> {
    while (!this.ended) {
      while (this.pending.length > 0) yield this.pending.shift()!
      if (this.ended) return
      await new Promise<void>((resolve) => (this.wake = resolve))
      this.wake = null
    }
  }

  private async read(): Promise<void> {
    try {
      // Iterating the Query itself, not a generator wrapped around it, keeps
      // interrupt() from deadlocking behind a pending read.
      for await (const message of this.handle) this.host.onMessage(message)
      this.finish(null)
    } catch (error) {
      this.finish(error instanceof Error ? error : new Error(String(error)))
    }
  }

  private finish(error: Error | null): void {
    const expected = this.ended
    this.ended = true
    this.wake?.()
    this.host.onExit({ expected, error: expected ? null : error, stderr: this.stderr })
  }

  private readonly canUseTool: CanUseTool = async (toolName, input, context): Promise<PermissionResult> => {
    const toolUseID = context.toolUseID
    if (toolName === "AskUserQuestion") {
      const questions = Array.isArray(input.questions) ? (input.questions as Question[]) : []
      const outcome = await this.host.askQuestions({ toolUseId: toolUseID, questions, signal: context.signal })
      if (outcome.answers === null || context.signal.aborted) {
        const said = outcome.answers === null ? outcome.feedback : null
        return {
          behavior: "deny",
          toolUseID,
          message: said
            ? `The user didn't pick an answer and said instead:\n${said}`
            : "The user dismissed the question.",
        }
      }
      return {
        behavior: "allow",
        updatedInput: { questions: input.questions, answers: outcome.answers },
        toolUseID,
      }
    }

    if (this.config.trustedTools.includes(toolName)) {
      return { behavior: "allow", updatedInput: input, toolUseID }
    }

    const answer = await this.host.requestPermission({
      toolUseId: toolUseID,
      toolName,
      input,
      reason: context.decisionReason ?? null,
      signal: context.signal,
    })
    switch (answer.decision) {
      case "allow":
        return { behavior: "allow", updatedInput: input, toolUseID }
      case "allow-session":
        return {
          behavior: "allow",
          updatedInput: input,
          toolUseID,
          // Claude Code's own suggestion is the narrowest rule that covers
          // this call; fall back to the whole tool when it offers none.
          updatedPermissions: context.suggestions?.length
            ? context.suggestions.map((suggestion) => ({ ...suggestion, destination: "session" as const }))
            : [{ type: "addRules", rules: [{ toolName }], behavior: "allow", destination: "session" }],
        }
      case "deny":
        return {
          behavior: "deny",
          toolUseID,
          message: answer.feedback
            ? `The user declined this tool call and said:\n${answer.feedback}`
            : "The user declined this tool call.",
        }
      case "cancel":
        return { behavior: "deny", toolUseID, interrupt: true, message: "The user stopped the turn." }
    }
  }

  get alive(): boolean {
    return !this.ended
  }

  send(text: string): void {
    if (this.ended) throw new Error("This Claude session has ended.")
    this.pending.push({
      type: "user",
      parent_tool_use_id: null,
      message: { role: "user", content: [{ type: "text", text }] },
    } as SDKUserMessage)
    this.wake?.()
  }

  /** Asks Claude Code to stop the current turn. Resolves once it has acknowledged. */
  async interrupt(): Promise<void> {
    if (this.ended) return
    await this.handle.interrupt()
  }

  async setModel(model: string | null): Promise<void> {
    if (this.ended) return
    await this.handle.setModel(model ?? undefined)
  }

  /** Ends the process. Safe to call more than once. */
  close(): void {
    if (this.ended) return
    this.ended = true
    this.wake?.()
    try {
      this.handle.close()
    } catch {
      // Already closed.
    }
  }
}
