// Differences between macOS, Windows and Linux that the main process shares:
// where command line tools live, how to start and stop them, and how to move
// files that another process may still have open.
const { spawn, spawnSync } = require("node:child_process")
const { existsSync, lstatSync, readFileSync } = require("node:fs")
const fs = require("node:fs/promises")
const { homedir } = require("node:os")
const {
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  sep,
} = require("node:path")

const mac = process.platform === "darwin"
const windows = process.platform === "win32"

// A desktop app often starts with a shorter PATH than a terminal, and keeps
// the old one after someone installs an agent while it is open.
function toolFolders(home = homedir(), env = process.env) {
  const own = [join(home, ".local/bin"), join(home, ".bun/bin")]
  if (mac) return [...own, "/opt/homebrew/bin", "/usr/local/bin"]
  if (windows) {
    const roaming = env.APPDATA || join(home, "AppData/Roaming")
    const local = env.LOCALAPPDATA || join(home, "AppData/Local")
    return [
      ...own,
      join(roaming, "npm"),
      join(local, "Programs/OpenAI/Codex/bin"),
      join(local, "Microsoft/WinGet/Links"),
    ]
  }
  return [
    ...own,
    "/usr/local/bin",
    join(home, ".npm-global/bin"),
    join(home, ".local/share/mise/shims"),
    "/home/linuxbrew/.linuxbrew/bin",
  ]
}
function toolPath(env = process.env, home) {
  return [env.PATH, ...toolFolders(home, env)].filter(Boolean).join(delimiter)
}
// Windows names the variable “Path”. A copied environment is case sensitive,
// so leave exactly one spelling for the child to read.
function toolEnv(extra, env = process.env) {
  const next = { ...env }
  for (const key of Object.keys(next))
    if (key.toUpperCase() === "PATH") delete next[key]
  return { ...next, PATH: toolPath(env), ...extra }
}

// Ignore relative entries. An agent can write files to its own folder.
function pathFolders(path) {
  return path
    .split(delimiter)
    .map((folder) => folder.replace(/^"(.*)"$/, "$1"))
    .filter(isAbsolute)
}
function isFile(path) {
  try {
    // An app execution alias can't be followed, but it can be started.
    const info = lstatSync(path)
    return info.isFile() || info.isSymbolicLink()
  } catch {
    return false
  }
}
// npm and pnpm install a batch file on Windows. Those need cmd.exe, which can't
// carry a multiline argument, so start the program the batch file points to.
function shimTarget(shim, path) {
  let text
  try {
    text = readFileSync(shim, "utf8")
  } catch {
    // A broken link. Keep looking.
    return
  }
  const match = /"%(?:~dp0|dp0%)\\?([^"%]+)"\s*%\*/.exec(text)
  const target = match && join(dirname(shim), match[1])
  if (!target || !isFile(target)) return
  if (/\.exe$/i.test(target)) return { file: target, args: [] }
  if (!/\.[cm]?js$/i.test(target)) return
  const node = [dirname(shim), ...pathFolders(path)]
    .map((folder) => join(folder, "node.exe"))
    .find(isFile)
  return node
    ? { file: node, args: [target] }
    : {
        file: process.execPath,
        args: [target],
        env: { ELECTRON_RUN_AS_NODE: "1" },
      }
}
// The program behind a command name, or undefined when it isn't installed.
function findTool(name, path = toolPath()) {
  const folders = pathFolders(path)
  if (!windows) {
    const file = folders.map((f) => join(f, name)).find((f) => existsSync(f))
    return file && { file, args: [] }
  }
  // Store aliases can belong to a desktop app with the same name as its CLI.
  const store = (folder) => /\\Microsoft\\WindowsApps\\?$/i.test(folder)
  for (const folder of [
    ...folders.filter((f) => !store(f)),
    ...folders.filter(store),
  ]) {
    const file = join(folder, name + ".exe")
    if (isFile(file)) return { file, args: [] }
    const shim = join(folder, name + ".cmd")
    const target = isFile(shim) && shimTarget(shim, path)
    if (target) return target
  }
}
// Resolve before starting so spawn, execFile and their errors keep working the
// same way. A missing tool still reports ENOENT.
function command(name, args, env) {
  const tool = windows ? findTool(name, env.PATH) : undefined
  return {
    file: tool?.file ?? name,
    args: [...(tool?.args ?? []), ...args],
    env: { ...env, ...tool?.env },
  }
}

// Tools start their own children: agents run commands, and a render runs a
// browser and FFmpeg. Mac and Linux signal the group made by “detached”.
// Windows has no groups, and a detached program there opens a console.
const group = windows ? { windowsHide: true } : { detached: true }
function stopTree(child, signal = "SIGTERM") {
  if (!child.pid || child.exitCode != null || child.signalCode) return
  try {
    if (!windows) return process.kill(-child.pid, signal)
    // Wait for it. Quitting ends our direct children, and then the tree below
    // them can no longer be found.
    spawnSync(
      join(process.env.SystemRoot || "C:\\Windows", "System32/taskkill.exe"),
      ["/pid", String(child.pid), "/t", "/f"],
      { windowsHide: true, stdio: "ignore", timeout: 5000 }
    )
  } catch {
    // It ended on its own.
  }
}
// Spawn's own signal and timeout only end the first process.
function spawnCancellable(file, args, { signal, timeout, ...options }) {
  if (!windows) return spawn(file, args, { signal, timeout, ...options })
  if (timeout) signal = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  const child = spawn(file, args, { windowsHide: true, ...options })
  const stop = () => stopTree(child)
  if (signal.aborted) stop()
  else signal.addEventListener("abort", stop, { once: true })
  child.once("close", () => signal.removeEventListener("abort", stop))
  return child
}

// Windows refuses to replace a file or move a folder while a scanner, indexer
// or closing process holds it. That normally clears within moments.
async function rename(from, to, check) {
  for (let attempt = 0; ; attempt++) {
    check?.()
    try {
      return await fs.rename(from, to)
    } catch (error) {
      if (
        !windows ||
        attempt >= 12 ||
        !["EPERM", "EACCES", "EBUSY"].includes(error.code)
      )
        throw error
      await new Promise((done) => setTimeout(done, 25 * (attempt + 1)))
    }
  }
}
function removeFolder(path) {
  return fs.rm(path, {
    recursive: true,
    force: true,
    ...(windows && { maxRetries: 10, retryDelay: 100 }),
  })
}
// Never part of a name in a stored path. On Windows a colon names a drive or a
// hidden stream.
const reserved = windows ? /[\\:]/ : /\\/
function inside(folder, file) {
  const path = relative(folder, file)
  return !!path && !isAbsolute(path) && path.split(sep)[0] !== ".."
}
function fileName(title) {
  return mac
    ? title.replace(/[/\\:]/g, "-")
    : title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/[. ]+$/, "") ||
        "Untitled"
}

// Open a terminal window someone can type an install or sign-in command into.
async function openTerminal(home = homedir()) {
  const start = (file, args = []) =>
    new Promise((resolve) => {
      const child = spawn(file, args, {
        cwd: home,
        env: toolEnv(),
        stdio: "ignore",
        detached: !windows,
        windowsHide: true,
      })
      child.once("error", () => resolve(false))
      child.once("spawn", () => {
        child.unref()
        resolve(true)
      })
    })
  // A shell started directly would read our empty input and close at once.
  // Start-Process opens one with a console of its own, in the user's terminal.
  if (windows) {
    const powershell = join(
      process.env.SystemRoot || "C:\\Windows",
      "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    return start(powershell, [
      "-NoProfile",
      "-Command",
      "Start-Process powershell.exe -ArgumentList -NoLogo -WorkingDirectory $env:USERPROFILE",
    ])
  }
  const preferred = process.env.TERMINAL
  for (const name of [
    ...(preferred ? [preferred] : []),
    "xdg-terminal-exec",
    "x-terminal-emulator",
    "ptyxis",
    "kgx",
    "gnome-terminal",
    "konsole",
    "ghostty",
    "alacritty",
    "kitty",
    "foot",
    "xfce4-terminal",
    "xterm",
  ]) {
    const tool = isAbsolute(name) ? { file: name } : findTool(name)
    if (tool && (await start(tool.file))) return true
  }
  return false
}

module.exports = {
  mac,
  windows,
  toolFolders,
  toolPath,
  toolEnv,
  findTool,
  command,
  group,
  stopTree,
  spawnCancellable,
  rename,
  removeFolder,
  reserved,
  inside,
  fileName,
  openTerminal,
}
