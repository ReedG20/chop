import { execFile, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { constants, existsSync } from "node:fs"
import { copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises"
import { basename, extname, join, relative, resolve, sep } from "node:path"

import type { AudioTrack, Filmstrip, MediaAsset, MediaKind, Waveform } from "@shared/types"

import { readJson, writeJson } from "../files"
import { which } from "../shellEnv"

const KINDS: Record<string, MediaKind> = {
  ".mp4": "video",
  ".mov": "video",
  ".m4v": "video",
  ".webm": "video",
  ".mkv": "video",
  ".mp3": "audio",
  ".wav": "audio",
  ".m4a": "audio",
  ".aac": "audio",
  ".ogg": "audio",
  ".flac": "audio",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".gif": "image",
  ".webp": "image",
  ".svg": "image",
  ".avif": "image",
}

export const MEDIA_EXTENSIONS = Object.keys(KINDS).map((ext) => ext.slice(1))

export function mediaKind(path: string): MediaKind | null {
  return KINDS[extname(path).toLowerCase()] ?? null
}

const WAVEFORM_RATE = 50
const WAVEFORM_SAMPLE_RATE = 8000
const FILMSTRIP_HEIGHT = 54
const FILMSTRIP_MAX_TILES = 60
/**
 * Chop holds a clip's whole source in memory to play it, so a long file is
 * kept smaller: mono at a lower rate past the first limit, and left to the
 * preview's own playback past the second.
 */
const AUDIO_FULL_SECONDS = 15 * 60
const AUDIO_MAX_SECONDS = 60 * 60

interface Probe {
  duration: number | null
  width: number | null
  height: number | null
  hasAudio: boolean
  readable: boolean
}

type ProbeCache = Record<string, Probe & { stamp: string }>

function posix(path: string): string {
  return path.split(sep).join("/")
}

function ffprobe(file: string): Promise<Probe> {
  const binary = which("ffprobe")
  const unknown: Probe = { duration: null, width: null, height: null, hasAudio: false, readable: false }
  if (!binary) return Promise.resolve(unknown)
  return new Promise((done) => {
    execFile(
      binary,
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
      { timeout: 30_000, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" },
      (error, stdout) => {
        if (error) return done(unknown)
        try {
          const data = JSON.parse(String(stdout)) as {
            format?: { duration?: string }
            streams?: {
              codec_type?: string
              width?: number
              height?: number
              duration?: string
              tags?: { rotate?: string }
              side_data_list?: { rotation?: number }[]
            }[]
          }
          const streams = data.streams ?? []
          const video = streams.find((s) => s.codec_type === "video")
          const audio = streams.some((s) => s.codec_type === "audio")
          const seconds = Number(data.format?.duration ?? video?.duration)
          // Phone footage is often stored sideways with a rotation flag.
          const rotation = Math.abs(
            Number(video?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? video?.tags?.rotate ?? 0)
          )
          const sideways = rotation === 90 || rotation === 270
          done({
            duration: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
            width: (sideways ? video?.height : video?.width) ?? null,
            height: (sideways ? video?.width : video?.height) ?? null,
            hasAudio: audio,
            readable: streams.length > 0,
          })
        } catch {
          done(unknown)
        }
      }
    )
  })
}

/**
 * A project keeps media in two folders. `assets/` is the person's own: what
 * they imported, untouched. `generated/` is for whatever gets made along the
 * way (a soundtrack pulled out of a recording, a converted copy, a generated
 * image), so the two never mix.
 */
const MEDIA_DIRS = [
  { name: "assets", generated: false },
  { name: "generated", generated: true },
]

/**
 * Everything Chop knows about the media in a project:
 * what they are, how long they run, and the waveform and filmstrip images
 * the timeline draws on clips. Results are cached under `.chop/cache`, keyed
 * by size and modified time, so reopening a project costs nothing.
 */
export class MediaLibrary {
  private probes: ProbeCache = {}
  private loaded = false
  private readonly jobs = new Map<string, Promise<unknown>>()
  /** Probes of files outside `assets/`, which the scan does not cover. */
  private readonly strays = new Map<string, Probe>()

  constructor(private readonly projectDir: string) {}

  private get cacheDir(): string {
    return join(this.projectDir, ".chop", "cache")
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    this.probes = await readJson<ProbeCache>(join(this.cacheDir, "media.json"), {})
    this.loaded = true
  }

  /** Lists the media in both folders, probing whatever is new or has changed. */
  async scan(): Promise<MediaAsset[]> {
    await this.load()
    const found: { absolute: string; bytes: number; stamp: string; generated: boolean }[] = []
    let generated = false
    const walk = async (dir: string, depth: number): Promise<void> => {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue
        const absolute = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (depth < 4) await walk(absolute, depth + 1)
        } else if (entry.isFile() && mediaKind(entry.name)) {
          try {
            const info = await stat(absolute)
            found.push({ absolute, bytes: info.size, stamp: `${info.size}:${Math.round(info.mtimeMs)}`, generated })
          } catch {
            // Removed between listing and stat.
          }
        }
      }
    }
    for (const dir of MEDIA_DIRS) {
      generated = dir.generated
      await walk(join(this.projectDir, dir.name), 0)
    }

    let dirty = false
    const assets = await Promise.all(
      found.map(async ({ absolute, bytes, stamp, generated }): Promise<MediaAsset> => {
        const path = posix(relative(this.projectDir, absolute))
        const kind = mediaKind(absolute)!
        let probe = this.probes[path]
        if (!probe || probe.stamp !== stamp) {
          probe = { ...(await ffprobe(absolute)), stamp }
          this.probes[path] = probe
          dirty = true
        }
        return {
          path,
          name: basename(absolute),
          kind,
          bytes,
          duration: kind === "image" ? null : probe.duration,
          width: probe.width,
          height: probe.height,
          hasAudio: kind === "audio" || (kind === "video" && probe.hasAudio),
          readable: probe.readable || kind === "image",
          generated,
        }
      })
    )
    const live = new Set(assets.map((asset) => asset.path))
    for (const path of Object.keys(this.probes)) {
      if (!live.has(path)) {
        delete this.probes[path]
        dirty = true
      }
    }
    if (dirty) {
      await writeJson(join(this.cacheDir, "media.json"), this.probes).catch(() => {})
    }
    return assets.sort(
      (a, b) =>
        Number(a.generated) - Number(b.generated) || a.name.localeCompare(b.name, undefined, { numeric: true })
    )
  }

  /**
   * Copies files into `assets/`. A file already inside the project is used
   * where it is. Returns the project-relative paths, in the order given.
   */
  async import(paths: string[]): Promise<{ imported: string[]; skipped: string[] }> {
    const assetsDir = join(this.projectDir, "assets")
    await mkdir(assetsDir, { recursive: true })
    const imported: string[] = []
    const skipped: string[] = []
    for (const source of paths) {
      const absolute = resolve(source)
      if (!mediaKind(absolute)) {
        skipped.push(basename(absolute))
        continue
      }
      let info
      try {
        info = await stat(absolute)
        if (!info.isFile()) throw new Error("not a file")
      } catch {
        skipped.push(basename(absolute))
        continue
      }
      if (absolute.startsWith(this.projectDir + sep)) {
        imported.push(posix(relative(this.projectDir, absolute)))
        continue
      }
      const ext = extname(absolute).toLowerCase()
      const stem =
        basename(absolute, extname(absolute))
          .normalize("NFKD")
          .replace(/[^\w.-]+/g, "-")
          .replace(/^-+|-+$/g, "") || "media"
      let target = join(assetsDir, `${stem}${ext}`)
      for (let n = 2; existsSync(target); n++) {
        // The same file dropped twice should not be copied twice.
        const existing = await stat(target).catch(() => null)
        if (existing && existing.size === info.size && Math.round(existing.mtimeMs) === Math.round(info.mtimeMs)) break
        target = join(assetsDir, `${stem}-${n}${ext}`)
      }
      if (!existsSync(target)) {
        // FICLONE makes this instant on APFS, however large the file.
        await copyFile(absolute, target, constants.COPYFILE_FICLONE)
      }
      imported.push(posix(relative(this.projectDir, target)))
    }
    return { imported, skipped }
  }

  private async keyFor(assetPath: string): Promise<{ absolute: string; key: string } | null> {
    const absolute = resolve(this.projectDir, assetPath)
    if (!absolute.startsWith(this.projectDir + sep)) return null
    try {
      const info = await stat(absolute)
      const key = createHash("sha1")
        .update(`${assetPath}:${info.size}:${Math.round(info.mtimeMs)}`)
        .digest("hex")
        .slice(0, 16)
      return { absolute, key }
    } catch {
      return null
    }
  }

  private once<T>(id: string, work: () => Promise<T>): Promise<T> {
    const running = this.jobs.get(id) as Promise<T> | undefined
    if (running) return running
    const job = work().finally(() => this.jobs.delete(id))
    this.jobs.set(id, job)
    return job
  }

  /** Peak amplitudes for drawing a clip's waveform. Null when there is no audio to read. */
  async waveform(assetPath: string): Promise<Waveform | null> {
    const located = await this.keyFor(assetPath)
    const ffmpeg = which("ffmpeg")
    if (!located || !ffmpeg) return null
    const file = join(this.cacheDir, `wave-${located.key}.json`)
    return this.once(`wave:${located.key}`, async () => {
      const cached = await readJson<Waveform | null>(file, null)
      if (cached?.peaks) return cached
      const peaks = await decodePeaks(ffmpeg, located.absolute)
      if (!peaks) return null
      const waveform: Waveform = { rate: WAVEFORM_RATE, peaks }
      await writeJson(file, waveform).catch(() => {})
      return waveform
    })
  }

  /**
   * The file's sound as a lossless track that starts exactly where the file
   * does, so a position in it is a position in the source. Null when there is
   * nothing to extract or the file is too long to hold in memory.
   */
  async audio(assetPath: string, baseUrl: string): Promise<AudioTrack | null> {
    const located = await this.keyFor(assetPath)
    const ffmpeg = which("ffmpeg")
    const kind = mediaKind(assetPath)
    if (!located || !ffmpeg || (kind !== "video" && kind !== "audio")) return null
    await this.load()
    let probe: Probe | undefined = this.probes[assetPath] ?? this.strays.get(located.key)
    if (!probe) {
      probe = await ffprobe(located.absolute)
      this.strays.set(located.key, probe)
    }
    if (!probe.hasAudio || !probe.duration || probe.duration > AUDIO_MAX_SECONDS) return null
    const full = probe.duration <= AUDIO_FULL_SECONDS
    const track = { sampleRate: full ? 48_000 : 32_000, channels: full ? 2 : 1 }
    // Named for the path first, so a file that changes replaces its old track.
    const family = `audio-${createHash("sha1").update(assetPath).digest("hex").slice(0, 10)}-`
    const name = `${family}${located.key}.flac`
    const file = join(this.cacheDir, name)
    return this.once(`audio:${located.key}`, async () => {
      if (!existsSync(file)) {
        await mkdir(this.cacheDir, { recursive: true })
        const partial = `${file}.part`
        const made = await run(
          ffmpeg,
          [
            "-v", "error", "-y",
            "-i", located.absolute,
            "-vn", "-map", "0:a:0",
            // Pads or trims the start so the first sample sits at time zero,
            // whatever offset the container gives the audio stream.
            "-af", `aresample=${track.sampleRate}:async=1:first_pts=0`,
            "-ac", String(track.channels),
            "-c:a", "flac", "-compression_level", "2",
            "-f", "flac", partial,
          ],
          300_000
        )
        if (!made) {
          await rm(partial, { force: true })
          return null
        }
        await rename(partial, file)
        for (const entry of await readdir(this.cacheDir).catch(() => [])) {
          if (entry.startsWith(family) && entry !== name) await rm(join(this.cacheDir, entry), { force: true })
        }
      }
      return { url: `${baseUrl}.chop/cache/${name}`, ...track }
    })
  }

  /** A strip of thumbnails across a video. `baseUrl` is the project's preview origin. */
  async filmstrip(assetPath: string, baseUrl: string): Promise<Filmstrip | null> {
    const located = await this.keyFor(assetPath)
    const ffmpeg = which("ffmpeg")
    if (!located || !ffmpeg) return null
    await this.load()
    const probe = this.probes[assetPath] ?? (await ffprobe(located.absolute))
    if (!probe.duration || !probe.width || !probe.height) return null
    const count = Math.max(1, Math.min(FILMSTRIP_MAX_TILES, Math.ceil(probe.duration)))
    const interval = probe.duration / count
    const tileWidth = Math.max(2, Math.round((FILMSTRIP_HEIGHT * probe.width) / probe.height / 2) * 2)
    const name = `film-${located.key}.jpg`
    const file = join(this.cacheDir, name)
    return this.once(`film:${located.key}`, async () => {
      if (!existsSync(file)) {
        await mkdir(this.cacheDir, { recursive: true })
        const args = (keyframesOnly: boolean): string[] => [
          "-v", "error", "-y",
          ...(keyframesOnly ? ["-skip_frame", "nokey"] : []),
          "-i", located.absolute,
          "-an",
          // The JPEG encoder refuses limited-range video unless it is converted.
          "-vf", `fps=${(1 / interval).toFixed(6)},scale=${tileWidth}:${FILMSTRIP_HEIGHT},tile=${count}x1,format=yuvj420p`,
          "-frames:v", "1",
          "-q:v", "5",
          file,
        ]
        // Decoding only keyframes is far faster on long footage, but a file
        // with sparse keyframes yields too few frames to fill the strip, so
        // that attempt can come back empty and the full decode has to run.
        if (interval * count > 600) await run(ffmpeg, args(true))
        if (!existsSync(file)) await run(ffmpeg, args(false))
        if (!existsSync(file)) return null
      }
      return {
        url: `${baseUrl}.chop/cache/${name}`,
        interval,
        count,
        tileWidth,
        tileHeight: FILMSTRIP_HEIGHT,
      }
    })
  }
}

function run(binary: string, args: string[], timeoutMs = 120_000): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(binary, args, { stdio: "ignore" })
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs)
    child.on("error", () => {
      clearTimeout(timer)
      done(false)
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      done(code === 0)
    })
  })
}

function decodePeaks(ffmpeg: string, file: string): Promise<number[] | null> {
  return new Promise((done) => {
    const child = spawn(
      ffmpeg,
      ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(WAVEFORM_SAMPLE_RATE), "-f", "s16le", "-"],
      { stdio: ["ignore", "pipe", "ignore"] }
    )
    const bucket = WAVEFORM_SAMPLE_RATE / WAVEFORM_RATE
    const peaks: number[] = []
    let filled = 0
    let peak = 0
    let carry: Buffer | null = null
    const timer = setTimeout(() => child.kill("SIGKILL"), 180_000)
    child.stdout.on("data", (chunk: Buffer) => {
      const data: Buffer = carry ? Buffer.concat([carry, chunk]) : chunk
      const usable = data.length - (data.length % 2)
      for (let i = 0; i < usable; i += 2) {
        const sample = Math.abs(data.readInt16LE(i))
        if (sample > peak) peak = sample
        if (++filled >= bucket) {
          peaks.push(Math.min(255, Math.round((peak / 32768) * 255)))
          filled = 0
          peak = 0
        }
      }
      carry = usable < data.length ? data.subarray(usable) : null
    })
    child.on("error", () => {
      clearTimeout(timer)
      done(null)
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      if (filled > 0) peaks.push(Math.min(255, Math.round((peak / 32768) * 255)))
      done(code === 0 && peaks.length > 0 ? peaks : null)
    })
  })
}
