const fs = require("node:fs/promises")
const { join, dirname } = require("node:path")
const { mkdtempSync, readdirSync, rmSync } = require("node:fs")
const { tmpdir } = require("node:os")
const { app, dialog, BrowserWindow, shell } = require("electron")
const { spawn } = require("node:child_process")
const { randomUUID } = require("node:crypto")
const { hash, freeze } = require("./history.cjs")
const { atomic, probe, directory, videoAssets } = require("./projects.cjs")
const { countExport } = require("./export-counts.cjs")
const { timeline } = require("./timeline.cjs")
const {
  windows,
  group,
  stopTree,
  toolEnv,
  rename,
  removeFolder,
  inside,
  fileName,
} = require("./platform.cjs")
const index = (r) => join(r.dir, "index.html")

async function fingerprint(record) {
  const html = await fs.readFile(index(record), "utf8")
  return hash(await freeze(record.dir, html, false))
}
async function expectsAudio(record) {
  const { parse } = await import("parse5")
  const sources = videoAssets(record.video)
  function audible(node) {
    const attrs = Object.fromEntries(
      (node.attrs || []).map((a) => [a.name, a.value])
    )
    if (!("muted" in attrs) && attrs["data-volume"] !== "0") {
      if (node.tagName === "audio" && attrs.src) return true
      if (
        node.tagName === "video" &&
        sources.some(
          (a) =>
            a.hasAudio &&
            (attrs.src === "assets/" + a.media ||
              attrs["data-chop-original"] === a.media)
        )
      )
        return true
    }
    return node.childNodes?.some(audible)
  }
  return audible(parse(await fs.readFile(index(record), "utf8")))
}
function render(record, destination, notify, key) {
  const id = randomUUID()
  const tmp = join(dirname(destination), ".chop-" + id + ".mp4")
  const cli = join(
    dirname(require.resolve("hyperframes/package.json")),
    "bin/hyperframes.mjs"
  )
  // Stopping it on Windows skips its own cleanup, so give it a folder that we
  // remove. Later exports reuse its frame cache, which stays where it was.
  const work = windows && mkdtempSync(join(tmpdir(), "chop-export-"))
  const env = toolEnv({
    ELECTRON_RUN_AS_NODE: "1",
    HYPERFRAMES_NO_TELEMETRY: "1",
    ...(work && {
      TEMP: work,
      TMP: work,
      HYPERFRAMES_EXTRACT_CACHE_DIR:
        process.env.HYPERFRAMES_EXTRACT_CACHE_DIR ??
        join(tmpdir(), "hyperframes-extract-cache-u"),
    }),
  })
  if (!env.HYPERFRAMES_BROWSER_PATH) notify({ preparing: true })
  const child = spawn(
    process.execPath,
    [
      cli,
      "render",
      record.dir,
      "--output",
      tmp,
      "--workers",
      "1",
      "--quality",
      "standard",
    ],
    { env, ...group, stdio: ["ignore", "pipe", "pipe"] }
  )
  function leftovers() {
    // It also works in a folder beside the export, named after the file. A long
    // path shortens that name.
    const folder = dirname(destination)
    let names = []
    try {
      names = readdirSync(folder)
    } catch {
      // A drive can be unplugged during an export.
    }
    const prefix = ".chop-" + id.slice(0, 8)
    return [
      work,
      ...names.filter((n) => n.includes(prefix)).map((n) => join(folder, n)),
    ]
  }
  // Quitting doesn't wait for the cleanup below.
  function quit() {
    stopTree(child)
    for (const path of leftovers())
      try {
        rmSync(path, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 100,
        })
      } catch {
        // Something else has it open.
      }
  }
  if (windows) app.once("will-quit", quit)
  let stopped = false,
    tail = "",
    percent = 0
  const output = (data) => {
    tail = (tail + data).slice(-3000)
    for (const match of tail.matchAll(/"pct":(\d+)/g)) {
      if (+match[1] > percent) {
        percent = +match[1]
        notify({ percent, preparing: false })
      }
    }
  }
  child.stdout.on("data", output)
  child.stderr.on("data", output)
  const done = new Promise((resolve, reject) => {
    child.once("error", reject)
    child.once("close", (code) => {
      if (stopped) reject(Error("Export cancelled"))
      else if (
        code !== 0 &&
        /chrome_not_found|chrome not found|failed to install chrome-headless-shell/i.test(
          tail
        )
      )
        reject(
          Error(
            "Couldn’t prepare the export renderer. Check your connection and disk space, then retry."
          )
        )
      else if (code !== 0)
        reject(
          Error(
            tail
              .split("\n")
              .filter((s) => s.trim() && !s.startsWith("@"))
              .slice(-3)
              .join(" ")
              .slice(-260) || "Couldn’t render this video."
          )
        )
      else resolve()
    })
  })
    .then(async () => {
      const check = await probe(tmp)
      if (
        !check.width ||
        !check.duration ||
        Math.abs(check.duration - record.video.duration) > 0.5 ||
        check.width !== record.video.width ||
        check.height !== record.video.height
      )
        throw Error(
          "Export verification failed. Check the cut size and duration."
        )
      if (!check.hasAudio && (await expectsAudio(record)))
        throw Error("The export is missing audio. Check your sound tracks.")
      if (stopped || key !== (await fingerprint(record)))
        throw Error("The export stopped or the cut changed. Export again.")
      await rename(tmp, destination, () => {
        if (stopped) throw Error("Export cancelled")
      }).catch((error) => {
        // Windows keeps a file locked while a player has it open.
        throw ["EPERM", "EACCES", "EBUSY"].includes(error.code)
          ? Error(
              "Couldn’t replace that file. Close any app that has it open, then export again."
            )
          : error
      })
    })
    .finally(async () => {
      if (!windows) return fs.rm(tmp, { force: true })
      for (const path of leftovers()) await removeFolder(path).catch(() => {})
      app.removeListener("will-quit", quit)
    })
  return {
    done,
    stop() {
      stopped = true
      stopTree(child)
    },
  }
}
function edits(handle, getLibrary, jobs, testing, shareExports) {
  // Avoid launching a decoder per clip when opening a long edit.
  let waveQueue = Promise.resolve()
  handle(
    "peaks",
    (id, media) => {
      const record = getLibrary().records.get(id)
      const result = waveQueue.then(() =>
        require("./processing.cjs").peaks(record, media)
      )
      waveQueue = result.catch(() => {})
      return result
    },
    true
  )
  handle("subtitles", async (id, track, format) => {
    const record = getLibrary().records.get(id)
    if (!["srt", "vtt"].includes(format)) throw Error("Invalid format")
    const { clips } = await timeline(record)
    const text = require("./timeline.cjs").subtitles(clips, track, format)
    const name = fileName(record.video.title) + "." + format
    const path = testing
      ? join(app.getPath("userData"), "captions." + format)
      : (
          await dialog.showSaveDialog({
            title: "Export subtitles",
            defaultPath: join(app.getPath("videos"), name),
            filters: [{ name: "Subtitles", extensions: [format] }],
          })
        ).filePath
    if (!path) return false
    if (!path.toLowerCase().endsWith("." + format) || inside(record.dir, path))
      throw Error("Choose a subtitle destination outside the video folder.")
    await atomic(path, text)
    return true
  })
  handle(
    "processClip",
    async (id, change) => {
      if (jobs.has(id) || change.action !== "effects")
        throw Error("Wait until the video is idle.")
      const controller = new AbortController()
      const state = { processing: true, activity: "Processing clip…" }
      const notify = (patch) => {
        for (const w of BrowserWindow.getAllWindows())
          w.webContents.send("chop:progress", id, patch)
      }
      jobs.set(id, { state, process: { stop: () => controller.abort() } })
      notify(state)
      try {
        const result = await timeline(
          getLibrary().records.get(id),
          change,
          controller.signal
        )
        notify({ released: true, preview: result.preview, processed: true })
        return result
      } catch (e) {
        notify({ released: true, processingError: e.message })
        throw e
      } finally {
        jobs.delete(id)
      }
    },
    true
  )
  handle("timeline", (id, change) => {
    if (change?.action === "effects") throw Error("Use clip processing.")
    if (change && jobs.has(id)) throw Error("Wait until the video is idle.")
    return timeline(getLibrary().records.get(id), change)
  })
  const receipt = async (id) =>
    join(
      await directory(join(app.getPath("userData"), "exports")),
      hash(getLibrary().root + id) + ".json"
    )
  handle("lastExport", async (id, action) => {
    const record = getLibrary().records.get(id)
    if (!record) return null
    const last = await fs
      .readFile(await receipt(id), "utf8")
      .then(JSON.parse)
      .catch(() => null)
    if (!last || !(await fs.lstat(last.path).catch(() => null))?.isFile())
      return null
    const current =
      last.key === (await fingerprint(record).catch(() => null)) &&
      last.modified === (await fs.stat(last.path)).mtimeMs
    if (!testing && action === "reveal") shell.showItemInFolder(last.path)
    if (!testing && action === "play") await shell.openPath(last.path)
    return { current, name: require("node:path").basename(last.path) }
  })
  let rendering = Promise.resolve()
  const destinations = new Set()
  handle("export", async (id) => {
    if (jobs.has(id)) throw Error("This video is busy.")
    const record = getLibrary().records.get(id)
    const destination = testing
      ? join(
          app.getPath("userData"),
          destinations.size ? id + ".mp4" : "export.mp4"
        )
      : (
          await dialog.showSaveDialog({
            title: "Export video",
            defaultPath: join(
              app.getPath("videos"),
              fileName(record.video.title) + ".mp4"
            ),
            filters: [{ name: "MP4 video", extensions: ["mp4"] }],
          })
        ).filePath
    if (!destination) return false
    if (
      !/\.mp4$/i.test(destination) ||
      inside(join(record.dir, "assets"), destination) ||
      inside(join(record.dir, "Versions"), destination)
    )
      throw Error("Choose an MP4 destination outside the media folder.")
    const key = await fingerprint(record)
    const file = await receipt(id)
    // Windows treats names that differ only by case as the same file.
    const target = windows ? destination.toLowerCase() : destination
    if (destinations.has(target))
      throw Error("That destination is already queued.")
    const job = { state: { exporting: true, percent: 0, waiting: true } }
    destinations.add(target)
    function notify(patch) {
      const state = { ...job.state, ...patch }
      job.state = state
      for (const w of BrowserWindow.getAllWindows())
        w.webContents.send("chop:progress", id, state)
    }
    const reportingEnabled = shareExports()
    function count(succeeded) {
      void countExport({
        reportingEnabled: reportingEnabled && shareExports(),
        testing,
        cloud: app.isPackaged && require("./package.json").chopCloud,
        succeeded,
      })
    }
    jobs.set(id, job)
    notify({})
    function release() {
      if (jobs.get(id) === job) {
        jobs.delete(id)
        destinations.delete(target)
      }
    }
    job.process = {
      stop() {
        job.cancelled = true
        release()
        notify({
          waiting: false,
          exporting: false,
          exportError: "Export cancelled",
        })
      },
    }
    rendering = rendering.then(async () => {
      if (job.cancelled) return
      notify({ waiting: false })
      try {
        if (key !== (await fingerprint(record)))
          throw Error("The cut changed. Export again.")
        if (job.cancelled) throw Error("Export cancelled")
        job.process = render(record, destination, notify, key)
        await job.process.done
        await atomic(file, {
          key,
          path: destination,
          modified: (await fs.stat(destination)).mtimeMs,
        })
        notify({ exporting: false, exported: destination })
        count(true)
      } catch (e) {
        if (!job.cancelled || jobs.get(id) === job) {
          notify({ exporting: false, exportError: e.message })
          if (e.message !== "Export cancelled") count(false)
        }
      } finally {
        release()
      }
    })
    return true
  })
}
module.exports = { edits }
