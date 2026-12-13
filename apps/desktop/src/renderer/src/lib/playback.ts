import type { Clip } from "@workspace/composition"

import { api } from "./api"
import { gainPoints, planVoices, projectPath, readCopies, type ParentCopy, type Voice } from "./audioPlan"
import { postControl, transport } from "./transport"

/**
 * Playback: the clock, and the sound.
 *
 * The preview can play a composition's media on its own, but it starts each
 * clip a moment late and then speeds the clip up until it has caught up with
 * the clock, which is heard as speech running fast after every cut. So Chop
 * plays the sound itself, from decoded samples booked on the audio clock,
 * where a cut lands on the exact sample. The preview is told to stay silent
 * for those clips and to follow Chop's clock for the picture.
 *
 * The playhead reads that same clock, so it moves whenever Chop is playing,
 * whatever the preview is doing. A clip Chop cannot reproduce exactly (see
 * `planVoices`) is left with the preview, which still follows the clock.
 */

/** Seconds between booking a sound and it reaching the output. */
const LEAD = 0.025
/** Voices are booked this many seconds before they are due. */
const LOOKAHEAD = 3
/** How often the preview is told the time, and new voices are booked. */
const BEAT_MS = 200
/** A clock that has not moved for this long is given up on. */
const STALL_MS = 500
/** Decoded sound Chop will hold at once. A source past it stays with the preview. */
const MEMORY_BUDGET = 1024 ** 3
/** A paused context lets go of the audio device after this long. */
const IDLE_MS = 60_000

interface Source {
  url: string
  /** Null when the file has no sound Chop can hold. */
  buffer: AudioBuffer | null
  bytes: number
}

interface Live {
  source: AudioBufferSourceNode
  edge: GainNode
}

interface Run {
  /** Where playback began. */
  from: number
  /**
   * Ties composition time to a clock. On the audio clock, `at` is when the
   * sample for `time` was booked and `lag` how much later the output device
   * lets it be heard; without a working output, `at` is on the wall clock.
   * Null until sound can start.
   */
  anchor: { time: number; at: number; lag: number; wall: boolean } | null
  requestedAt: number
  /** Whether the preview has been told to play. */
  announced: boolean
  /** The last time reported, so the clock never steps back. */
  last: number
  lastRaw: number
  lastRawAt: number
}

type Listener = (time: number, ended: boolean) => void

let clips: Clip[] = []
let baseUrl = ""
let duration = 0
let muted = false
let listener: Listener | null = null

let frame: Window | null = null
const copies = new WeakMap<Window, ParentCopy[]>()
/** The claim list last sent to each frame, to avoid repeating it. */
const sent = new WeakMap<Window, string>()
let claims: string[] = []
let voices: Voice[] = []

const sources = new Map<string, Source>()
const loading = new Set<string>()
/** Bumped when the project changes, so a decode that finishes late is dropped. */
let epoch = 0

let context: AudioContext | null = null
let master: GainNode | null = null
const live = new Map<string, Live>()
/** Voices that have played out in this run. */
const spent = new Set<string>()

/** Only made when a test asks how loud the output is. */
let meter: AnalyserNode | null = null

let run: Run | null = null
let beat = 0
let raf = 0
let idle = 0

function audio(): { context: AudioContext; master: GainNode } {
  if (!context || !master) {
    context = new AudioContext({ latencyHint: "interactive" })
    master = context.createGain()
    master.gain.value = muted ? 0 : 1
    master.connect(context.destination)
    context.addEventListener("statechange", onContextState)
    if (!run) idle = window.setTimeout(() => void context?.suspend(), IDLE_MS)
  }
  return { context, master }
}

/**
 * How far the speakers run behind the audio clock. Wireless headphones are
 * late enough to see, so the picture is held back to match. The device only
 * reports it once sound is flowing, so the last known figure is kept.
 */
let latency = 0

function clock(): number {
  if (!run) return 0
  const { anchor } = run
  if (!anchor) return run.from
  const raw = anchor.wall || !context ? performance.now() / 1000 : context.currentTime - anchor.lag
  return anchor.time + Math.max(0, raw - anchor.at)
}

function anchorToAudio(time: number): void {
  if (!run || !context) return
  if (context.outputLatency > 0) latency = context.outputLatency
  run.anchor = { time, at: context.currentTime + LEAD, lag: latency, wall: false }
  run.lastRaw = Number.NEGATIVE_INFINITY
  run.lastRawAt = performance.now()
}

function silence(id: string): void {
  const voice = live.get(id)
  if (!voice || !context) return
  live.delete(id)
  // A few milliseconds of fade, so cutting a waveform mid-swing does not click.
  const now = context.currentTime
  voice.edge.gain.cancelScheduledValues(now)
  voice.edge.gain.setValueAtTime(voice.edge.gain.value, now)
  voice.edge.gain.linearRampToValueAtTime(0, now + 0.012)
  try {
    voice.source.stop(now + 0.02)
  } catch {
    // Already stopped.
  }
}

/** Books every voice that is due and not yet sounding. */
function book(): void {
  if (!run?.anchor || run.anchor.wall || !context || !master) return
  const { anchor } = run
  // The earliest moment a new sound can start, and the composition time that moment is.
  const at = Math.max(anchor.at, context.currentTime + 0.02)
  const time = anchor.time + (at - anchor.at)
  for (const voice of voices) {
    if (live.has(voice.id) || spent.has(voice.id)) continue
    if (voice.start - time > LOOKAHEAD || voice.start + voice.duration - time < 0.01) continue
    const buffer = sources.get(voice.path)?.buffer
    if (!buffer) continue
    const into = Math.max(0, time - voice.start)
    const offset = voice.mediaStart + into
    if (offset >= buffer.duration) {
      spent.add(voice.id)
      continue
    }
    const when = at + Math.max(0, voice.start - time)
    const source = context.createBufferSource()
    source.buffer = buffer
    const level = context.createGain()
    const points = gainPoints(voice, into)
    level.gain.setValueAtTime(points[0]?.value ?? voice.volume, when)
    for (const point of points.slice(1)) {
      level.gain.linearRampToValueAtTime(point.value, when + (point.at - into))
    }
    const edge = context.createGain()
    if (into > 0) {
      // Joining a clip partway through: ease in rather than start on a click.
      edge.gain.setValueAtTime(0, when)
      edge.gain.linearRampToValueAtTime(1, when + 0.008)
    }
    source.connect(level).connect(edge).connect(master)
    source.start(when, offset, voice.duration - into)
    source.onended = () => {
      if (live.get(voice.id)?.source === source) {
        live.delete(voice.id)
        spent.add(voice.id)
      }
      edge.disconnect()
    }
    live.set(voice.id, { source, edge })
  }
}

function claimsFor(target: Window): string[] {
  if (target === frame) return claims
  const known = copies.get(target)
  // A frame that has not listed its clips yet is given the last list, which
  // an edit rarely changes, so it never plays over Chop while it loads.
  if (!known) return claims
  return planVoices(known, clips, baseUrl)
    .filter((voice) => sources.get(voice.path)?.buffer)
    .map((voice) => voice.claim)
}

function sendClaims(target: Window, force = false): void {
  const list = claimsFor(target)
  const signature = list.join("\n")
  if (!force && sent.get(target) === signature) return
  sent.set(target, signature)
  postControl(target, "set-parent-audio", { clips: list })
}

async function load(path: string): Promise<void> {
  if (loading.has(path)) return
  loading.add(path)
  const started = epoch
  let changed = false
  try {
    const track = await api.invoke("project:audio", path)
    if (started !== epoch) return
    const known = sources.get(path)
    if (!track) {
      changed = known?.buffer != null || !known
      sources.set(path, { url: "", buffer: null, bytes: 0 })
    } else if (known?.url !== track.url) {
      const response = await fetch(track.url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      // Decoding through a context of the track's own rate keeps it at that rate.
      const decoder = new OfflineAudioContext(track.channels, 1, track.sampleRate)
      const buffer = await decoder.decodeAudioData(await response.arrayBuffer())
      if (started !== epoch) return
      const bytes = buffer.length * buffer.numberOfChannels * 4
      let held = 0
      for (const [other, source] of sources) if (other !== path) held += source.bytes
      const fits = held + bytes <= MEMORY_BUDGET
      sources.set(path, { url: track.url, buffer: fits ? buffer : null, bytes: fits ? bytes : 0 })
      changed = true
      // Opened ahead of the first play, so the output's latency is known by then.
      audio()
    }
  } catch {
    // Left out of `sources`, so the next change to the project tries again.
  } finally {
    loading.delete(path)
  }
  if (changed && started === epoch) refresh()
}

/** Works out again which clips Chop plays, and brings the sound in line with it. */
function refresh(): void {
  const planned = planVoices(frame ? (copies.get(frame) ?? []) : [], clips, baseUrl)
  for (const voice of planned) {
    if (!sources.has(voice.path)) void load(voice.path)
  }
  voices = planned.flatMap((voice) => {
    const source = sources.get(voice.path)
    return source?.buffer ? [{ ...voice, id: `${voice.id}|${source.url}` }] : []
  })
  const wanted = new Set(voices.map((voice) => voice.id))
  for (const id of [...live.keys()]) {
    if (!wanted.has(id)) silence(id)
  }
  claims = voices.map((voice) => voice.claim)
  if (frame) sendClaims(frame)
  book()
}

function tell(): void {
  if (!run?.announced) return
  transport.audioClock(run.last)
}

function advance(): void {
  if (!run) return
  const now = performance.now()
  if (!run.anchor) {
    // The audio context never came up. Play on without sound rather than not at all.
    if (now - run.requestedAt > STALL_MS) run.anchor = { time: run.from, at: now / 1000, lag: 0, wall: true }
  } else if (!run.anchor.wall && context) {
    const raw = context.currentTime
    if (raw > run.lastRaw) {
      run.lastRaw = raw
      run.lastRawAt = now
    } else if (now - run.lastRawAt > STALL_MS) {
      // The output device went away mid-play.
      run.anchor = { time: clock(), at: now / 1000, lag: 0, wall: true }
      for (const id of [...live.keys()]) silence(id)
    }
  }
  const time = Math.min(duration, Math.max(run.last, clock()))
  run.last = time
  if (!run.announced && time > run.from) {
    // The preview starts with the sound, not with the request for it.
    run.announced = true
    tell()
    transport.play()
  }
  if (time >= duration) {
    const report = listener
    halt()
    report?.(duration, true)
    return
  }
  listener?.(time, false)
}

function onContextState(): void {
  if (!context || context.state !== "running" || !run?.anchor?.wall) return
  // Sound is back: move from the wall clock onto the audio clock where we are.
  anchorToAudio(run.last)
  book()
}

function halt(): number | null {
  if (!run) return null
  const time = Math.min(duration, Math.max(run.last, clock()))
  run = null
  window.clearInterval(beat)
  cancelAnimationFrame(raf)
  for (const id of [...live.keys()]) silence(id)
  spent.clear()
  transport.pause()
  transport.audioClock(null)
  idle = window.setTimeout(() => void context?.suspend(), IDLE_MS)
  return time
}

export const playback = {
  /** Called on every frame while playing, and once more with `ended` at the end. */
  listen(next: Listener | null): void {
    listener = next
  },

  /** What is on the timeline, and where its files are served from. */
  setTimeline(nextClips: Clip[], nextBaseUrl: string, nextDuration: number): void {
    if (nextBaseUrl !== baseUrl) {
      // A different project.
      halt()
      epoch += 1
      sources.clear()
      loading.clear()
      voices = []
      claims = []
      frame = null
    }
    clips = nextClips
    baseUrl = nextBaseUrl
    duration = nextDuration
    const used = new Set<string>()
    for (const clip of clips) {
      const path = clip.src ? projectPath(clip.src, baseUrl) : null
      if (path) used.add(path)
    }
    for (const path of [...sources.keys()]) {
      // A file that changed gets a new track; one that left the timeline is let go.
      if (used.has(path)) void load(path)
      else sources.delete(path)
    }
    refresh()
  },

  /** The frame on screen changed. */
  attach(next: Window | null): void {
    frame = next
    if (!next) return
    refresh()
    sendClaims(next, true)
    if (run?.announced) {
      tell()
      transport.play()
    }
  },

  /** A frame has loaded, or rebuilt its timeline: tell it which clips to leave to Chop. */
  greet(target: Window): void {
    sendClaims(target, true)
  },

  /** A frame listed its audible clips. */
  setCopies(target: Window, media: unknown): void {
    copies.set(target, readCopies(media))
    if (target === frame) refresh()
    else sendClaims(target)
  },

  start(time: number): void {
    halt()
    window.clearTimeout(idle)
    const started: Run = {
      from: time,
      anchor: null,
      requestedAt: performance.now(),
      announced: false,
      last: time,
      lastRaw: Number.NEGATIVE_INFINITY,
      lastRawAt: performance.now(),
    }
    run = started
    const { context: ctx } = audio()
    const begin = (): void => {
      if (run !== started || started.anchor) return
      anchorToAudio(time)
      book()
    }
    if (ctx.state === "running") begin()
    else void ctx.resume().then(begin, () => {})
    beat = window.setInterval(() => {
      advance()
      book()
      tell()
    }, BEAT_MS)
    const tick = (): void => {
      raf = requestAnimationFrame(tick)
      advance()
    }
    raf = requestAnimationFrame(tick)
  },

  /** Stops, and returns where playback had reached. Null when it was not playing. */
  stop(): number | null {
    return halt()
  },

  setMuted(next: boolean): void {
    muted = next
    if (context && master) master.gain.setTargetAtTime(next ? 0 : 1, context.currentTime, 0.01)
  },

  /** For tests: what the engine is doing right now, and how loud its output is. */
  inspect() {
    let level = 0
    if (context && master) {
      if (!meter) {
        meter = context.createAnalyser()
        meter.fftSize = 2048
        master.connect(meter)
      }
      const samples = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(samples)
      level = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length)
    }
    return {
      level,
      playing: run !== null,
      clock: !run?.anchor ? "none" : run.anchor.wall ? "wall" : "audio",
      time: run ? run.last : null,
      context: context?.state ?? "none",
      latency: context ? Math.round((context.baseLatency + context.outputLatency) * 1000) : null,
      listed: frame ? (copies.get(frame)?.length ?? null) : null,
      voices: voices.length,
      sounding: live.size,
      claims: claims.length,
      sources: [...sources].map(([path, source]) => ({ path, ready: source.buffer !== null })),
    }
  },
}
