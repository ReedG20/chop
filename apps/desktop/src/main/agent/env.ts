import { readFileSync } from "node:fs"
import { chmod, mkdir, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { homedir } from "node:os"
import { delimiter, dirname, join } from "node:path"

import { app } from "electron"

// Not named `require`: the bundler declares its own for ESM output.
const nodeRequire = createRequire(import.meta.url)

/**
 * Variables a parent Claude Code session leaves behind. If Chop is itself
 * started from inside Claude Code (or T3 Code), these would make the child
 * believe it is a nested session of that host. The list mirrors T3 Code's.
 */
const HOST_SESSION_VARS = [
  "CLAUDECODE",
  "CLAUDE_CODE_SESSION_ID",
  "CLAUDE_CODE_HOST_SESSION_ID",
  "CLAUDE_CODE_CHILD_SESSION",
  "CLAUDE_CODE_SESSION_ATTENDED",
  "CLAUDE_CODE_MESSAGING_SOCKET",
  "CLAUDE_CODE_MESSAGING_TOKEN",
  "CLAUDE_CODE_EXECPATH",
  "CLAUDE_CODE_DESKTOP_APP_VERSION",
  "CLAUDE_CODE_SSE_PORT",
  "CLAUDE_EFFORT",
  "CLAUDE_PID",
  "CLAUDE_AGENT_SDK_VERSION",
  // Anything the agent launches with Electron's binary would run as plain
  // Node and exit if this leaked through.
  "ELECTRON_RUN_AS_NODE",
]

let shimDir: string | null = null

/** Where the bundled HyperFrames CLI's entry script lives on disk. */
export function hyperframesCliPath(): string {
  const manifestPath = nodeRequire.resolve("hyperframes/package.json")
  const manifest = nodeRequire(manifestPath) as { bin?: string | Record<string, string> }
  const bin =
    typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.hyperframes
  if (!bin) throw new Error("The bundled HyperFrames CLI has no entry script.")
  return join(dirname(manifestPath), bin).replace("app.asar", "app.asar.unpacked")
}

/**
 * Puts a `hyperframes` command on the agent's PATH that runs the copy of the
 * CLI bundled with Chop on Electron's own Node. The agent then never needs
 * `npx`, a system Node, or the network to lint, snapshot or render.
 */
export async function ensureCliShim(): Promise<string> {
  if (shimDir) return shimDir
  const dir = join(app.getPath("userData"), "bin")
  await mkdir(dir, { recursive: true })
  const script = [
    "#!/bin/sh",
    "# Written by Chop on every launch. Runs the HyperFrames CLI bundled with the app.",
    `ELECTRON_RUN_AS_NODE=1 exec ${shellQuote(process.execPath)} ${shellQuote(hyperframesCliPath())} "$@"`,
    "",
  ].join("\n")
  const path = join(dir, "hyperframes")
  await writeFile(path, script)
  await chmod(path, 0o755)
  shimDir = dir
  return dir
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** Environment for the HyperFrames CLI, whoever starts it. */
export function hyperframesEnv(): Record<string, string> {
  return {
    HYPERFRAMES_NO_TELEMETRY: "1",
    HYPERFRAMES_NO_UPDATE_CHECK: "1",
    HYPERFRAMES_SKIP_SKILLS: "1",
    DO_NOT_TRACK: "1",
  }
}

/**
 * Environment for the `claude` process. Like T3 Code, Chop inherits the
 * user's environment untouched apart from the host-session variables, so
 * whatever login Claude Code already uses (a Claude subscription, an API
 * key, a cloud provider) is the one it keeps using.
 */
export function claudeEnv(extra: Record<string, string> = {}): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {
    ...process.env,
    ...hyperframesEnv(),
    CLAUDE_CODE_ENTRYPOINT: "chop",
    ...extra,
  }
  for (const name of HOST_SESSION_VARS) delete env[name]
  if (shimDir) env.PATH = [shimDir, env.PATH ?? ""].join(delimiter)
  return env
}

/**
 * How inline settings reach Claude Code. Sending them in the first request
 * keeps them off the command line, where other users of the Mac could read
 * them, but only Claude Code 2.1.327 and later can read them there.
 */
export function settingsDelivery(version: string | null): "initialize" | "argv" {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(version ?? "")
  if (!match) return "argv"
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const atLeast = major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 327)))
  return atLeast ? "initialize" : "argv"
}

/**
 * Settings in the person's own `~/.claude/settings.json` that decide how
 * Claude Code signs in. Chop starts Claude Code without that file, so its
 * hooks, plugins, connectors and permission rules stay out of the editor;
 * these few are passed back in so a login set up there (an API key helper, a
 * cloud provider, a proxy) keeps working.
 *
 * `customHeadersHelper` is honoured only from the settings file itself, so a
 * login that depends on it can't be carried over.
 */
const SIGN_IN_COMMANDS = ["apiKeyHelper", "awsCredentialExport", "awsAuthRefresh", "gcpAuthRefresh", "proxyAuthHelper"]
const LOGIN_METHODS = new Set(["claudeai", "console", "gateway"])

export function signInSettings(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {}
  const source = raw as Record<string, unknown>
  const picked: Record<string, unknown> = {}
  for (const key of SIGN_IN_COMMANDS) {
    if (typeof source[key] === "string" && source[key]) picked[key] = source[key]
  }
  if (typeof source.forceLoginMethod === "string" && LOGIN_METHODS.has(source.forceLoginMethod)) {
    picked.forceLoginMethod = source.forceLoginMethod
  }
  if (source.env && typeof source.env === "object") {
    const env = Object.fromEntries(
      Object.entries(source.env as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    )
    if (Object.keys(env).length > 0) picked.env = env
  }
  return picked
}

/** {@link signInSettings} from the settings file Claude Code itself reads. */
export function readSignInSettings(): Record<string, unknown> {
  const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")
  try {
    return signInSettings(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")))
  } catch {
    return {}
  }
}
