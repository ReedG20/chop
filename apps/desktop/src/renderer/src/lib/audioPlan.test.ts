import { describe, expect, it } from "vitest"

import type { Clip } from "@workspace/composition"

import { copyKey, gainPoints, planVoices, projectPath, readCopies, voiceGain, type ParentCopy, type Voice } from "./audioPlan"

const BASE = "http://127.0.0.1:5000/p/token/"

function clip(patch: Partial<Clip>): Clip {
  return {
    id: "clip",
    key: "clip",
    editable: true,
    kind: "video",
    tag: "video",
    label: "clip",
    start: 0,
    duration: 4,
    end: 4,
    track: 0,
    startExpr: null,
    durationImplicit: false,
    mediaStart: 0,
    playbackRate: 1,
    volume: null,
    src: "assets/take.mp4",
    hasAudio: true,
    sourceDuration: 60,
    nested: false,
    zIndex: null,
    ...patch,
  }
}

function copy(patch: Partial<ParentCopy>): ParentCopy {
  return {
    kind: "video",
    src: `${BASE}assets/take.mp4`,
    start: 0,
    duration: 4,
    mediaStart: 0,
    loop: false,
    attrs: {},
    ...patch,
  }
}

describe("projectPath", () => {
  it("reads a path inside the project however it is written", () => {
    expect(projectPath("assets/take.mp4", BASE)).toBe("assets/take.mp4")
    expect(projectPath("./assets/my%20take.mp4?v=2", BASE)).toBe("assets/my take.mp4")
    expect(projectPath(`${BASE}assets/take.mp4`, BASE)).toBe("assets/take.mp4")
  })

  it("refuses anything outside it", () => {
    expect(projectPath("https://example.com/a.mp3", BASE)).toBeNull()
    expect(projectPath("../other/a.mp3", BASE)).toBeNull()
    expect(projectPath("assets/take.mp4", "")).toBeNull()
  })
})

describe("readCopies", () => {
  it("keeps well-formed entries and drops the rest", () => {
    const copies = readCopies([
      { kind: "audio", src: "a", start: 1, duration: 2, mediaStart: 0, loop: false, attrs: { "data-volume": "0.2", bad: 4 } },
      { kind: "image", src: "a", start: 1, mediaStart: 0 },
      { kind: "video", src: "a", start: "1", mediaStart: 0 },
      null,
    ])
    expect(copies).toEqual([
      { kind: "audio", src: "a", start: 1, duration: 2, mediaStart: 0, loop: false, attrs: { "data-volume": "0.2" } },
    ])
    expect(readCopies("nope")).toEqual([])
  })
})

describe("planVoices", () => {
  it("pairs jump cuts on one source by where each one starts", () => {
    const clips = [
      clip({ id: "a", start: 0, duration: 4, mediaStart: 1 }),
      clip({ id: "b", start: 4, duration: 3, mediaStart: 9.5 }),
    ]
    const copies = [copy({ start: 4, mediaStart: 9.5 }), copy({ start: 0, mediaStart: 1 })]
    const voices = planVoices(copies, clips, BASE)
    expect(voices.map((voice) => [voice.start, voice.duration, voice.mediaStart])).toEqual([
      [4, 3, 9.5],
      [0, 4, 1],
    ])
    expect(voices[0]?.claim).toBe(copyKey(copies[0]!))
    expect(voices[0]?.path).toBe("assets/take.mp4")
  })

  it("uses the timeline's resolved start for a relative one", () => {
    const voices = planVoices([copy({ start: 0 })], [clip({ start: 12.5, startExpr: "intro + 0.5" })], BASE)
    expect(voices).toHaveLength(1)
    expect(voices[0]?.start).toBe(12.5)
  })

  it("gives two identical clips a voice each", () => {
    const copies = [copy({}), copy({ layer: 1 })]
    const voices = planVoices(copies, [clip({ id: "a" }), clip({ id: "b" })], BASE)
    expect(new Set(voices.map((voice) => voice.claim)).size).toBe(2)
  })

  it("leaves to the preview what Chop cannot reproduce", () => {
    expect(planVoices([copy({})], [clip({ playbackRate: 1.5 })], BASE)).toEqual([])
    expect(planVoices([copy({ loop: true })], [clip({})], BASE)).toEqual([])
    expect(planVoices([copy({ attrs: { "data-fx-chain": "[]" } })], [clip({})], BASE)).toEqual([])
    expect(planVoices([copy({ src: "https://example.com/take.mp4" })], [clip({})], BASE)).toEqual([])
    // Inside a nested composition: on the page, but not on Chop's timeline.
    expect(planVoices([copy({ start: 2 })], [clip({ start: 9 })], BASE)).toEqual([])
  })

  it("reads volume and fades, shortening fades that overlap", () => {
    const [voice] = planVoices(
      [copy({ kind: "audio", attrs: { "data-fade-in": "3", "data-fade-out": "5" } })],
      [clip({ kind: "audio", tag: "audio", volume: 0.16, duration: 4 })],
      BASE
    )
    expect(voice?.volume).toBe(0.16)
    expect(voice?.fadeIn).toBeCloseTo(1.5)
    expect(voice?.fadeOut).toBeCloseTo(2.5)
  })
})

describe("gain", () => {
  const voice: Voice = {
    id: "v",
    claim: "v",
    path: "a.m4a",
    start: 10,
    duration: 20,
    mediaStart: 0,
    volume: 0.5,
    fadeIn: 2,
    fadeOut: 4,
  }

  it("ramps in and out in straight lines", () => {
    expect(voiceGain(voice, 0)).toBe(0)
    expect(voiceGain(voice, 1)).toBeCloseTo(0.25)
    expect(voiceGain(voice, 10)).toBe(0.5)
    expect(voiceGain(voice, 18)).toBeCloseTo(0.25)
    expect(voiceGain(voice, 20)).toBe(0)
  })

  it("lists every corner still ahead", () => {
    expect(gainPoints(voice, 0)).toEqual([
      { at: 0, value: 0 },
      { at: 2, value: 0.5 },
      { at: 16, value: 0.5 },
      { at: 20, value: 0 },
    ])
    expect(gainPoints(voice, 17)).toEqual([
      { at: 17, value: 0.375 },
      { at: 20, value: 0 },
    ])
  })

  it("is one level when there are no fades", () => {
    expect(gainPoints({ ...voice, fadeIn: 0, fadeOut: 0 }, 3)).toEqual([{ at: 3, value: 0.5 }])
  })
})
