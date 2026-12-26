import { execFileSync } from "node:child_process"
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join, basename } from "node:path"
import { existsSync } from "node:fs"

const root = import.meta.dirname
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" })
const platform = process.platform
const mac = platform === "darwin"
const windows = platform === "win32"
const exe = windows ? ".exe" : ""

const recipeName = mac ? "build-media.sh" : "build-media-linux.sh"
const rebuild = {
  darwin: `with bash build-media.sh /path/to/output on a Mac with Xcode, CMake and pkg-config.`,
  linux: `with bash build-media-linux.sh linux /path/to/output on x86-64 Linux. The script lists
the packages it needs.`,
  win32: `with bash build-media-linux.sh win32 /path/to/output on x86-64 Linux or WSL. The script
lists the packages it needs.`,
}[platform]

function buildMedia(recipe, cache) {
  if (mac) return run("/bin/bash", [recipe, cache])
  if (!windows) return run("bash", [recipe, "linux", cache])
  // The Windows tools are cross-compiled, so the build needs a Linux shell.
  const linuxPath = (path) =>
    execFileSync(
      "wsl.exe",
      ["-e", "wslpath", "-a", path.replaceAll("\\", "/")],
      {
        encoding: "utf8",
      }
    ).trim()
  try {
    run("wsl.exe", ["-e", "bash", linuxPath(recipe), "win32", linuxPath(cache)])
  } catch (cause) {
    throw Error(
      `Couldn’t build the media tools in WSL. Install a WSL distribution such as Ubuntu, then run this inside it and try again:
  sudo apt install build-essential nasm cmake pkg-config zlib1g-dev curl xz-utils gcc-mingw-w64-x86-64-posix g++-mingw-w64-x86-64-posix libz-mingw-w64-dev`,
      { cause }
    )
  }
}

// The binaries stay separate from Electron. Keep the exact source archives,
// licenses and build recipe with every copy, including updater installations.
export async function packageMedia(dir, tmp, release) {
  const media = join(dir, "media")
  const cache = join(
    root,
    "node_modules/.cache",
    mac ? "chop-media" : "chop-media-" + platform
  )
  const recipe = join(root, recipeName)
  const previous = await readFile(join(cache, "sources", recipeName)).catch(
    () => null
  )
  const required = [
    "bin/ffmpeg" + exe,
    "bin/ffprobe" + exe,
    "bin/whisper-cli" + exe,
    "sources/ffmpeg.tar.xz",
    "sources/x264.tar.gz",
    "sources/whisper.tar.gz",
    "sources/FFmpeg-GPLv2.txt",
    "sources/x264-COPYING.txt",
    "sources/whisper.cpp-LICENSE.txt",
  ]
  if (
    release ||
    !previous?.equals(await readFile(recipe)) ||
    required.some((name) => !existsSync(join(cache, name)))
  ) {
    await rm(cache, { force: true, recursive: true })
    await mkdir(cache, { recursive: true })
    buildMedia(recipe, cache)
  }
  for (const name of [...required, "sources/" + recipeName]) {
    await cp(join(cache, name), join(media, name))
  }
  await writeFile(
    join(media, "README.txt"),
    `Chop runs FFmpeg and FFprobe as separate executables. These builds include
x264 and are distributed under the GNU GPL version 2 or later. See sources/
for the licenses, corresponding source archives and ${recipeName}. Rebuild
${rebuild}
whisper.cpp is distributed under its MIT license in the same folder.
The private CPython runtime includes LICENSE.txt in ${windows ? "downloader" : "downloader/lib/python3.13"}.
yt-dlp and its JS helpers include license information under site-packages.
`
  )

  // uv supplies a relocatable interpreter. Isolate it from both the user's
  // Python installation and scripts in the working directory.
  const version = "3.13.17"
  const pythonDir = join(tmp, "python")
  // An installed uv may be older than this Python release.
  const uv = (args) =>
    mac ? run("uv", args) : run("uvx", ["uv@0.14.0", ...args])
  uv(["python", "install", version, "--install-dir", pythonDir, "--no-bin"])
  const architecture = process.arch === "arm64" ? "aarch64" : "x86_64"
  const runtime = join(
    pythonDir,
    "cpython-" +
      version +
      "-" +
      { darwin: "macos", linux: "linux", win32: "windows" }[platform] +
      "-" +
      architecture +
      "-" +
      (platform === "linux" ? "gnu" : "none")
  )
  const downloader = join(media, "downloader")
  const python = join(downloader, windows ? "python.exe" : "bin/python3.13")
  const lib = join(downloader, windows ? "Lib" : "lib/python3.13")
  const omit = new Set([
    "__pycache__",
    "site-packages",
    "ensurepip",
    "idlelib",
    "tkinter",
    "turtledemo",
    "lib-dynload",
  ])
  const copyLibrary = (from) =>
    cp(from, lib, {
      recursive: true,
      filter: (path) => !omit.has(basename(path)),
    })
  if (windows) {
    await mkdir(downloader, { recursive: true })
    for (const name of [
      "python.exe",
      "python3.dll",
      "python313.dll",
      "vcruntime140.dll",
      "vcruntime140_1.dll",
      "LICENSE.txt",
    ])
      await cp(join(runtime, name), join(downloader, name))
    // Leave out Tcl/Tk and CPython's own test extensions.
    await cp(join(runtime, "DLLs"), join(downloader, "DLLs"), {
      recursive: true,
      filter: (path) =>
        !/^(_tkinter|tcl|tk|_test|_ctypes_test|xx)/i.test(basename(path)),
    })
    await copyLibrary(join(runtime, "Lib"))
  } else {
    await mkdir(join(downloader, "bin"), { recursive: true })
    await cp(join(runtime, "bin/python3.13"), python)
    await copyLibrary(join(runtime, "lib/python3.13"))
    await mkdir(join(lib, "lib-dynload"), { recursive: true })
  }
  uv([
    "pip",
    "install",
    "--python",
    python,
    "--target",
    join(lib, "site-packages"),
    "--only-binary",
    ":all:",
    "yt-dlp==2026.12.12",
    "yt-dlp-ejs==0.9.0",
  ])
  // uv’s console script hardcodes the temporary staging directory.
  await rm(join(lib, "site-packages/bin"), { recursive: true, force: true })
  if (!mac) run(python, ["-I", "-B", "-c", "import ssl, zlib, sqlite3, ctypes"])
  run(python, ["-I", "-B", "-m", "yt_dlp", "--version"])
  run(join(media, "bin/ffmpeg" + exe), ["-version"])
  run(join(media, "bin/ffprobe" + exe), ["-version"])
  execFileSync(join(media, "bin/whisper-cli" + exe), ["--help"], {
    stdio: "ignore",
  })
}
