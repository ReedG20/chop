import { execFile } from "node:child_process"
import { homedir } from "node:os"

import { query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk"

import type {
  BinaryStatus,
  ClaudeAccount,
  ClaudeStatus,
  ModelOption,
  Toolchain,
} from "@shared/types"

import { claudeEnv, settingsDelivery } from "./agent/env"
import { errorMessage } from "./files"
import { which } from "./shellEnv"

function run(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<{ ok: boolean; stdout: string; code: string | null }> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { env, timeout: timeoutMs, encoding: "utf8", maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        const code = error ? String((error as NodeJS.ErrnoException).code ?? "") : null
        resolve({ ok: !error, stdout: String(stdout ?? ""), code })
      }
    )
  })
}

async function checkBinary(name: string, versionArg: string): Promise<BinaryStatus> {
  const path = which(name)
  if (!path) return { found: false, path: null, version: null }
  const result = await run(path, [versionArg], process.env, 10_000)
  const version = /version\s+(\S+)/i.exec(result.stdout)?.[1] ?? null
  return { found: result.ok, path, version }
}

function describeAccount(account: {
  email?: string
  organization?: string
  subscriptionType?: string
  tokenSource?: string
  apiKeySource?: string
  apiProvider?: string
}): ClaudeAccount {
  const provider = account.apiProvider ?? "firstParty"
  const subscription = account.subscriptionType?.trim()
  let plan: string
  let usesSubscription = false
  if (provider !== "firstParty") {
    const names: Record<string, string> = {
      bedrock: "Amazon Bedrock",
      vertex: "Google Vertex AI",
      foundry: "Microsoft Foundry",
      gateway: "Enterprise gateway",
    }
    plan = names[provider] ?? "Cloud provider"
  } else if (subscription) {
    usesSubscription = true
    // Some versions report "max", others "Claude Max".
    const bare = subscription.replace(/^claude\s+/i, "")
    plan = `Claude ${bare.charAt(0).toUpperCase()}${bare.slice(1)}`
  } else if (account.apiKeySource && account.apiKeySource !== "none") {
    plan = "API key"
  } else {
    usesSubscription = !!account.email
    plan = account.email ? "Claude account" : "Signed in"
  }
  return {
    email: account.email ?? null,
    organization: account.organization ?? null,
    plan,
    usesSubscription,
  }
}

function isSignedOut(account: {
  email?: string
  subscriptionType?: string
  tokenSource?: string
  apiKeySource?: string
  apiProvider?: string
}): boolean {
  if (account.apiProvider && account.apiProvider !== "firstParty") return false
  const hasKey = !!account.apiKeySource && account.apiKeySource !== "none"
  return (
    (account.tokenSource ?? "none") === "none" &&
    !hasKey &&
    !account.email &&
    !account.subscriptionType
  )
}

/**
 * Asks Claude Code who is signed in and which models it offers, without
 * spending anything: the prompt stream never yields, so no request reaches
 * the API. This is the probe T3 Code uses.
 */
async function probeClaude(
  executable: string,
  version: string
): Promise<{ account: ClaudeAccount; signedOut: boolean; models: ModelOption[] }> {
  const abort = new AbortController()
  const never = (async function* (): AsyncGenerator<SDKUserMessage> {
    await new Promise<void>((resolve) =>
      abort.signal.addEventListener("abort", () => resolve(), { once: true })
    )
  })()
  const probe = query({
    prompt: never,
    options: {
      pathToClaudeCodeExecutable: executable,
      cwd: homedir(),
      persistSession: false,
      abortController: abort,
      settings: { disableAllHooks: true },
      settingsDelivery: settingsDelivery(version),
      allowedTools: [],
      mcpServers: {},
      strictMcpConfig: true,
      env: {
        ...claudeEnv(),
        ENABLE_CLAUDEAI_MCP_SERVERS: "false",
        CLAUDE_CODE_AUTO_CONNECT_IDE: "0",
        CLAUDE_CODE_IDE_SKIP_AUTO_INSTALL: "1",
      },
      stderr: () => {},
    },
  })
  const timer = setTimeout(() => abort.abort(), 45_000)
  try {
    const init = await probe.initializationResult()
    return {
      account: describeAccount(init.account ?? {}),
      signedOut: isSignedOut(init.account ?? {}),
      models: (init.models ?? []).map((model) => ({
        value: model.value,
        label: model.displayName,
        description: model.description,
        efforts: model.supportsEffort ? (model.supportedEffortLevels ?? []) : [],
      })),
    }
  } finally {
    clearTimeout(timer)
    abort.abort()
    try {
      probe.close()
    } catch {
      // Already gone.
    }
  }
}

export async function checkClaude(overridePath: string | null): Promise<ClaudeStatus> {
  const executable = which(overridePath ?? "claude")
  if (!executable) {
    return {
      state: "missing",
      message: overridePath
        ? `Nothing was found at ${overridePath}.`
        : "Claude Code isn't installed, or isn't on your PATH.",
    }
  }
  const versionRun = await run(executable, ["--version"], claudeEnv(), 20_000)
  if (!versionRun.ok) {
    return {
      state: versionRun.code === "ENOENT" ? "missing" : "error",
      version: null,
      message: "Claude Code was found but didn't start. Try running `claude --version` in a terminal.",
    } as ClaudeStatus
  }
  const version = /(\d+\.\d+\.\d+\S*)/.exec(versionRun.stdout)?.[1] ?? versionRun.stdout.trim()
  try {
    const probe = await probeClaude(executable, version)
    if (probe.signedOut) {
      return {
        state: "signed-out",
        version,
        message: "Claude Code isn't signed in. Run `claude auth login` in a terminal, then check again.",
      }
    }
    return { state: "ready", version, path: executable, account: probe.account, models: probe.models }
  } catch (error) {
    return {
      state: "error",
      version,
      message: `Claude Code didn't answer: ${errorMessage(error)}`,
    }
  }
}

export async function checkToolchain(claudePath: string | null): Promise<Toolchain> {
  const [claude, ffmpeg, ffprobe] = await Promise.all([
    checkClaude(claudePath),
    checkBinary("ffmpeg", "-version"),
    checkBinary("ffprobe", "-version"),
  ])
  return { claude, ffmpeg, ffprobe }
}
