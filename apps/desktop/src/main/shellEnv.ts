import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir, userInfo } from "node:os"
import { delimiter, join } from "node:path"

/**
 * An app launched from Finder inherits launchd's bare PATH, not the one the
 * user's shell builds, so `claude`, `ffmpeg` and `node` would all look
 * missing. This asks the login shell for its PATH once at startup, the same
 * way T3 Code does, and falls back to the usual install locations.
 */

const MARK = "__CHOP_PATH__"

function captureFromShell(shell: string, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    const child = execFile(
      shell,
      ["-ilc", `printf '${MARK}%s${MARK}' "$PATH"`],
      {
        timeout: timeoutMs,
        killSignal: "SIGKILL",
        encoding: "utf8",
        // A shell profile that reads stdin would otherwise hang the launch.
        env: { ...process.env, TERM: "dumb" },
      },
      (_error, stdout) => {
        const value = String(stdout ?? "").split(MARK)[1]
        resolve(value && value.includes("/") ? value : null)
      }
    )
    child.stdin?.end()
  })
}

function wellKnownDirs(): string[] {
  const home = homedir()
  return [
    join(home, ".local", "bin"),
    join(home, ".bun", "bin"),
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ].filter((dir) => existsSync(dir))
}

function merge(...lists: (string | null | undefined)[]): string {
  const seen = new Set<string>()
  for (const list of lists) {
    for (const dir of (list ?? "").split(delimiter)) {
      if (dir) seen.add(dir)
    }
  }
  return [...seen].join(delimiter)
}

export async function hydratePath(): Promise<void> {
  if (process.platform === "win32") return
  const shells = [process.env.SHELL, safeUserShell(), "/bin/zsh"].filter(
    (shell, index, all): shell is string => !!shell && all.indexOf(shell) === index
  )
  let captured: string | null = null
  for (const shell of shells) {
    captured = await captureFromShell(shell, 5000)
    if (captured) break
  }
  process.env.PATH = merge(captured, process.env.PATH, wellKnownDirs().join(delimiter))
}

function safeUserShell(): string | undefined {
  try {
    return userInfo().shell ?? undefined
  } catch {
    return undefined
  }
}

/** Finds an executable on PATH. Returns null when it is not there. */
export function which(name: string, path = process.env.PATH ?? ""): string | null {
  if (name.includes("/")) return existsSync(name) ? name : null
  for (const dir of path.split(delimiter)) {
    if (!dir) continue
    const candidate = join(dir, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}
