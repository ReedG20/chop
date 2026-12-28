const { delimiter, join } = require("node:path")
const { existsSync, mkdirSync } = require("node:fs")
const { mac, windows } = require("./platform.cjs")

const bin = join(__dirname, "media/bin")
const python = join(
  __dirname,
  "media/downloader",
  windows ? "python.exe" : "bin/python3.13"
)
const program = (name) => join(bin, windows ? name + ".exe" : name)

function browser() {
  const places = mac
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    : windows
      ? [
          process.env.ProgramFiles,
          process.env["ProgramFiles(x86)"],
          process.env.LOCALAPPDATA,
        ]
          .filter(Boolean)
          .map((folder) => join(folder, "Google/Chrome/Application/chrome.exe"))
      : // A Snap or Flatpak browser can't read the library, so skip those.
        [
          "/opt/google/chrome/chrome",
          "/usr/bin/google-chrome-stable",
          "/usr/bin/chromium",
        ]
  return places.find((path) => existsSync(path))
}

// Only change Chop's own process and its children. Agents can use the same
// tools by name. HyperFrames also supports explicit binary paths.
function configureMedia(app, testing) {
  if (app.isPackaged) {
    process.env.PATH = bin + delimiter + process.env.PATH
    process.env.HYPERFRAMES_FFMPEG_PATH = program("ffmpeg")
    process.env.HYPERFRAMES_FFPROBE_PATH = program("ffprobe")
    process.env.HYPERFRAMES_WHISPER_PATH = program("whisper-cli")
    process.env.HYPERFRAMES_CACHE_DIR ||= join(
      app.getPath("userData"),
      "Media Cache"
    )
    // HyperFrames only trusts a cache no other account can write to. Some Linux
    // systems make new folders group-writable.
    if (!mac && !windows)
      mkdirSync(process.env.HYPERFRAMES_CACHE_DIR, {
        recursive: true,
        mode: 0o700,
      })
  }
  // Leave this unset on a clean computer. HyperFrames downloads its pinned
  // headless browser on first export and reuses its private cache.
  const chrome = browser()
  if (testing && process.env.CHOP_TEST_MANAGED_BROWSER) {
    delete process.env.HYPERFRAMES_BROWSER_PATH
  } else if (chrome) {
    process.env.HYPERFRAMES_BROWSER_PATH ||= chrome
  }
}
module.exports = { configureMedia, python, bin }
