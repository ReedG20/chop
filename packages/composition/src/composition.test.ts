import { describe, expect, it } from "vitest"

import {
  applyOps,
  buildClipHtml,
  canSplit,
  clipsAt,
  firstFreeTrack,
  nearestFreeStart,
  nextZIndex,
  parseComposition,
  resolveMove,
  restackOps,
  snap,
  trimEnd,
  trimStart,
  uniqueId,
  withInlineZIndex,
  type Clip,
} from "./index"

const FILM = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    #title { color: #fff; } /* keep me */
  </style>
</head>
<body>
  <!-- the stage -->
  <div id="root" data-composition-id="main" data-start="0" data-duration="10"
       data-width="1920" data-height="1080" data-fps="30">
    <video id="a-roll" class="clip" src="assets/interview.mp4"
           data-start="0" data-duration="6" data-media-start="2.5" data-track-index="0"
           data-has-audio="true" playsinline
           style="position:absolute; z-index:1"></video>
    <img id="logo" class="clip" src="assets/logo.png" data-start="6" data-duration="4" data-track-index="0" style="z-index:2" />
    <audio id="music" class="clip" src="assets/music.mp3" data-start="0" data-duration="10" data-track-index="2" data-volume="0.4"></audio>
    <div id="title" class="clip" data-start="0.5" data-duration="4" data-track-index="1">
      <span id="title-text">Hello, timeline</span>
    </div>
  </div>
  <script>
    window.__timelines = window.__timelines || {};
    const tl = gsap.timeline({ paused: true });
    tl.to("#title-text", { opacity: 0, duration: 0.4 }, 4.1);
    window.__timelines["main"] = tl;
  </script>
</body>
</html>
`

function clip(html: string, id: string): Clip {
  const found = parseComposition(html).clips.find((c) => c.id === id)
  if (!found) throw new Error(`no clip ${id}`)
  return found
}

describe("parseComposition", () => {
  it("reads the root and every timed element", () => {
    const composition = parseComposition(FILM)
    expect(composition.root).toEqual({
      compositionId: "main",
      width: 1920,
      height: 1080,
      fps: 30,
      duration: 10,
      durationImplicit: false,
    })
    expect(composition.clips.map((c) => [c.id, c.kind, c.start, c.end, c.track])).toEqual([
      ["a-roll", "video", 0, 6, 0],
      ["logo", "image", 6, 10, 0],
      ["music", "audio", 0, 10, 2],
      ["title", "text", 0.5, 4.5, 1],
    ])
    expect(composition.maxTrack).toBe(2)
    expect(composition.issues).toEqual([])
  })

  it("reads media details", () => {
    const video = clip(FILM, "a-roll")
    expect(video.mediaStart).toBe(2.5)
    expect(video.hasAudio).toBe(true)
    expect(video.label).toBe("interview.mp4")
    expect(clip(FILM, "music").volume).toBe(0.4)
    expect(clip(FILM, "title").label).toBe("Hello, timeline")
  })

  it("treats a muted video as silent even if it claims audio", () => {
    const html = FILM.replace("playsinline", "playsinline muted")
    expect(clip(html, "a-roll").hasAudio).toBe(false)
  })

  it("resolves a start that points at another clip's end", () => {
    const html = FILM.replace(
      'id="logo" class="clip" src="assets/logo.png" data-start="6"',
      'id="logo" class="clip" src="assets/logo.png" data-start="a-roll + 0.5"'
    )
    const logo = clip(html, "logo")
    expect(logo.start).toBe(6.5)
    expect(logo.startExpr).toBe("a-roll + 0.5")
  })

  it("lands an unresolvable or cyclic start at 0 and says so", () => {
    const html = FILM.replace('data-start="6"', 'data-start="nope"').replace(
      'data-start="0.5"',
      'data-start="title - 1"'
    )
    const composition = parseComposition(html)
    expect(composition.clips.find((c) => c.id === "logo")!.start).toBe(0)
    expect(composition.clips.find((c) => c.id === "title")!.start).toBe(0)
    expect(composition.issues.map((i) => i.code)).toEqual([
      "unresolved_start",
      "unresolved_start",
    ])
  })

  it("sizes media without a duration from the source length", () => {
    const html = FILM.replace(' data-start="0" data-duration="6"', ' data-start="0"')
    const video = parseComposition(html, {
      mediaDurations: { "assets/interview.mp4": 12.5 },
    }).clips[0]!
    expect(video.durationImplicit).toBe(true)
    expect(video.duration).toBe(10)
    expect(video.sourceDuration).toBe(12.5)
  })

  it("gives an image without a duration three seconds", () => {
    const html = FILM.replace('data-start="6" data-duration="4"', 'data-start="6"')
    expect(clip(html, "logo").duration).toBe(3)
  })

  it("flags elements it cannot address", () => {
    const html = FILM.replace('id="logo" ', "").replace('id="music"', 'id="title"')
    const composition = parseComposition(html)
    expect(composition.issues.map((i) => i.code).sort()).toEqual([
      "duplicate_id",
      "duplicate_id",
      "missing_id",
    ])
    expect(composition.clips.filter((c) => c.editable).map((c) => c.id)).toEqual(["a-roll"])
    expect(new Set(composition.clips.map((c) => c.key)).size).toBe(4)
  })

  it("reports a file with no composition instead of throwing", () => {
    const composition = parseComposition("<p>not a film</p>")
    expect(composition.root).toBeNull()
    expect(composition.issues[0]!.code).toBe("no_root")
    expect(parseComposition("").clips).toEqual([])
  })

  it("finds a root wrapped in a template", () => {
    const html = `<template><div data-composition-id="scene" data-duration="3"><p id="t" data-start="0" data-duration="3">Hi</p></div></template>`
    const composition = parseComposition(html)
    expect(composition.root?.compositionId).toBe("scene")
    expect(composition.clips).toHaveLength(1)
  })

  it("marks clips nested inside another clip", () => {
    const html = FILM.replace(
      '<span id="title-text">Hello, timeline</span>',
      '<span id="title-text" data-start="1" data-duration="2">Hello</span>'
    )
    const nested = clip(html, "title-text")
    expect(nested.nested).toBe(true)
    expect(clip(html, "title").nested).toBe(false)
  })
})

describe("applyOps: set", () => {
  it("changes only the attribute values it was asked to", () => {
    const result = applyOps(FILM, [{ type: "set", id: "title", start: 1.25, track: 3 }])
    expect(result.failures).toEqual([])
    const expected = FILM.replace(
      'data-start="0.5" data-duration="4" data-track-index="1"',
      'data-start="1.25" data-duration="4" data-track-index="3"'
    )
    expect(result.html).toBe(expected)
  })

  it("adds an attribute that was not there, after the last one", () => {
    const result = applyOps(FILM, [{ type: "set", id: "logo", mediaStart: 0, volume: 0.5 }])
    expect(result.html).toContain('style="z-index:2" data-volume="0.5" />')
    // A zero in-point is not written when there was none to begin with.
    expect(result.html).not.toContain('id="logo" class="clip" src="assets/logo.png" data-media-start')
  })

  it("moves the in-point on the attribute the element already uses", () => {
    const html = FILM.replace("data-media-start", "data-playback-start")
    const result = applyOps(html, [{ type: "set", id: "a-roll", mediaStart: 4 }])
    expect(result.html).toContain('data-playback-start="4"')
    expect(result.html).not.toContain("data-media-start")
  })

  it("replaces a relative start with the number", () => {
    const html = FILM.replace('data-start="6" data-duration="4"', 'data-start="a-roll" data-duration="4"')
    const result = applyOps(html, [{ type: "set", id: "logo", start: 5 }])
    expect(clip(result.html, "logo").startExpr).toBeNull()
    expect(clip(result.html, "logo").start).toBe(5)
  })

  it("drops a legacy data-end when it writes a duration", () => {
    const html = FILM.replace('data-start="0.5" data-duration="4"', 'data-start="0.5" data-end="4.5"')
    const result = applyOps(html, [{ type: "set", id: "title", duration: 2 }])
    expect(result.html).not.toContain("data-end")
    expect(clip(result.html, "title").end).toBe(2.5)
  })

  it("rounds to milliseconds and never writes -0", () => {
    const result = applyOps(FILM, [{ type: "set", id: "title", start: 1 / 3 }])
    expect(result.html).toContain('data-start="0.333"')
    const zero = applyOps(FILM, [{ type: "set", id: "title", start: -0 }])
    expect(zero.html).toContain('id="title" class="clip" data-start="0"')
  })

  it("refuses nonsense and reports a missing clip without touching the file", () => {
    const result = applyOps(FILM, [
      { type: "set", id: "ghost", start: 1 },
      { type: "set", id: "title", duration: 0 },
      { type: "set", id: "title", start: -1 },
    ])
    expect(result.failures).toHaveLength(3)
    expect(result.changed).toBe(false)
    expect(result.html).toBe(FILM)
  })

  it("keeps applying after a failure", () => {
    const result = applyOps(FILM, [
      { type: "set", id: "ghost", start: 1 },
      { type: "set", id: "title", start: 2 },
    ])
    expect(result.failures).toHaveLength(1)
    expect(clip(result.html, "title").start).toBe(2)
  })

  it("preserves CRLF line endings", () => {
    const crlf = FILM.replace(/\n/g, "\r\n")
    const result = applyOps(crlf, [{ type: "set", id: "a-roll", start: 1 }])
    expect(result.html.replace(/\r\n/g, "")).not.toContain("\n")
    expect(clip(result.html, "a-roll").start).toBe(1)
  })
})

describe("applyOps: root duration", () => {
  it("grows the root when a clip runs past it", () => {
    const result = applyOps(FILM, [{ type: "set", id: "logo", duration: 9 }])
    expect(result.composition.root!.duration).toBe(15)
  })

  it("shrinks the root when it was following the clips", () => {
    const result = applyOps(FILM, [
      { type: "set", id: "music", duration: 8 },
      { type: "set", id: "logo", duration: 1 },
    ])
    expect(result.composition.root!.duration).toBe(8)
  })

  it("leaves a root the author made longer than its clips", () => {
    const html = FILM.replace('data-start="0" data-duration="10"', 'data-start="0" data-duration="30"')
    const result = applyOps(html, [{ type: "set", id: "logo", duration: 1 }])
    expect(result.composition.root!.duration).toBe(30)
  })

  it("keeps the length when the last clip is deleted", () => {
    const result = applyOps(FILM, [
      { type: "delete", ids: ["a-roll", "logo", "music", "title"] },
    ])
    expect(result.composition.clips).toEqual([])
    expect(result.composition.root!.duration).toBe(10)
  })

  it("honours an explicit length", () => {
    const result = applyOps(FILM, [{ type: "setRootDuration", duration: 42 }])
    expect(result.composition.root!.duration).toBe(42)
    expect(applyOps(FILM, [{ type: "setRootDuration", duration: 0 }]).failures).toHaveLength(1)
  })
})

describe("applyOps: delete", () => {
  it("removes the element and its line, leaving the rest byte for byte", () => {
    const result = applyOps(FILM, [{ type: "delete", ids: ["logo"] }])
    const line =
      '    <img id="logo" class="clip" src="assets/logo.png" data-start="6" data-duration="4" data-track-index="0" style="z-index:2" />\n'
    expect(FILM).toContain(line)
    // The root was tracking the clips at 10 and music still ends there.
    expect(result.html).toBe(FILM.replace(line, ""))
  })

  it("removes a multi-line element cleanly", () => {
    const result = applyOps(FILM, [{ type: "delete", ids: ["a-roll"] }])
    expect(result.html).not.toContain("a-roll")
    expect(result.html).toContain('data-fps="30">\n    <img id="logo"')
  })

  it("removes only the element when it shares its line", () => {
    const html = `<div data-composition-id="m" data-duration="2"><p id="a" data-start="0" data-duration="1">A</p><p id="b" data-start="1" data-duration="1">B</p></div>`
    const result = applyOps(html, [{ type: "delete", ids: ["a"] }])
    expect(result.html).toBe(
      `<div data-composition-id="m" data-duration="2"><p id="b" data-start="1" data-duration="1">B</p></div>`
    )
  })

  it("handles a parent and its nested clip in one go", () => {
    const html = FILM.replace(
      '<span id="title-text">',
      '<span id="title-text" data-start="1" data-duration="2">'
    )
    const result = applyOps(html, [{ type: "delete", ids: ["title-text", "title"] }])
    expect(result.failures).toEqual([])
    expect(result.composition.clips.map((c) => c.id)).toEqual(["a-roll", "logo", "music"])
    expect(result.html).toContain("<script>")
  })

  it("fails when nothing matched", () => {
    expect(applyOps(FILM, [{ type: "delete", ids: ["ghost"] }]).failures).toHaveLength(1)
  })
})

describe("applyOps: split", () => {
  it("cuts a video in two and carries the in-point across", () => {
    const result = applyOps(FILM, [{ type: "split", id: "a-roll", at: 2 }])
    expect(result.failures).toEqual([])
    expect(result.createdIds).toEqual(["a-roll-2"])
    const left = clip(result.html, "a-roll")
    const right = clip(result.html, "a-roll-2")
    expect([left.start, left.duration, left.mediaStart]).toEqual([0, 2, 2.5])
    expect([right.start, right.duration, right.mediaStart]).toEqual([2, 4, 4.5])
    expect(right.track).toBe(0)
    expect(right.hasAudio).toBe(true)
  })

  it("keeps the copy on its own line at the same indent", () => {
    const result = applyOps(FILM, [{ type: "split", id: "logo", at: 8 }])
    expect(result.html).toContain(
      'style="z-index:2" />\n    <img id="logo-2" class="clip" src="assets/logo.png" data-start="8" data-duration="2"'
    )
    // An image has no in-point to move.
    expect(result.html).not.toContain("data-media-start=\"2\"")
  })

  it("scales the in-point by playback rate", () => {
    const html = FILM.replace('data-media-start="2.5"', 'data-media-start="2.5" data-playback-rate="2"')
    const result = applyOps(html, [{ type: "split", id: "a-roll", at: 2 }])
    expect(clip(result.html, "a-roll-2").mediaStart).toBe(6.5)
  })

  it("can split the half it just made, with a fresh id each time", () => {
    const result = applyOps(FILM, [
      { type: "split", id: "a-roll", at: 2 },
      { type: "split", id: "a-roll-2", at: 4 },
    ])
    expect(result.createdIds).toEqual(["a-roll-2", "a-roll-3"])
    expect(
      result.composition.clips.filter((c) => c.kind === "video").map((c) => [c.start, c.end])
    ).toEqual([
      [0, 2],
      [2, 4],
      [4, 6],
    ])
  })

  it("avoids ids used anywhere in the document", () => {
    const html = FILM.replace('id="title-text"', 'id="a-roll-2"')
    expect(applyOps(html, [{ type: "split", id: "a-roll", at: 2 }]).createdIds).toEqual([
      "a-roll-3",
    ])
  })

  it("refuses an edge, and an animated element", () => {
    expect(applyOps(FILM, [{ type: "split", id: "a-roll", at: 0 }]).failures).toHaveLength(1)
    expect(applyOps(FILM, [{ type: "split", id: "a-roll", at: 6 }]).failures).toHaveLength(1)
    expect(applyOps(FILM, [{ type: "split", id: "a-roll", at: 5.99 }]).failures).toHaveLength(1)
    const text = applyOps(FILM, [{ type: "split", id: "title", at: 2 }])
    expect(text.failures[0]!.reason).toMatch(/Ask Chop/)
    expect(canSplit(clip(FILM, "title"))).toBe(false)
    expect(canSplit(clip(FILM, "music"))).toBe(true)
  })
})

describe("applyOps: duplicate and insert", () => {
  it("copies a clip to a new time and track", () => {
    const result = applyOps(FILM, [{ type: "duplicate", id: "music", start: 10, track: 3 }])
    const copy = clip(result.html, "music-2")
    expect([copy.start, copy.duration, copy.track, copy.volume]).toEqual([10, 10, 3, 0.4])
    expect(result.composition.root!.duration).toBe(20)
  })

  it("appends a new clip as the root's last child", () => {
    const source = buildClipHtml({
      kind: "video",
      id: "b-roll",
      src: "assets/b roll & more.mp4",
      start: 10,
      duration: 5,
      track: 1,
      hasAudio: false,
      zIndex: nextZIndex(FILM),
    })
    const result = applyOps(FILM, [{ type: "insert", html: source }])
    expect(result.createdIds).toEqual(["b-roll"])
    expect(result.html).toContain(
      `    </div>\n    <video id="b-roll" class="clip" src="assets/b roll &amp; more.mp4" data-start="10" data-duration="5" data-track-index="1" muted playsinline style="position:absolute; left:0; top:0; width:100%; height:100%; object-fit:contain; z-index:3"></video>\n  </div>\n  <script>`
    )
    const added = clip(result.html, "b-roll")
    expect(added.src).toBe("assets/b roll & more.mp4")
    expect(added.hasAudio).toBe(false)
    expect(result.composition.root!.duration).toBe(15)
  })

  it("lets the first clip set the length of an empty composition", () => {
    const html = `<div data-composition-id="m" data-duration="10"></div>`
    const first = buildClipHtml({ kind: "video", id: "a", src: "assets/a.mp4", start: 0, duration: 6, track: 0 })
    const one = applyOps(html, [{ type: "insert", html: first }])
    expect(one.composition.root!.duration).toBe(6)
    // From then on the length follows the clips in both directions.
    const two = applyOps(one.html, [{ type: "set", id: "a", duration: 4 }])
    expect(two.composition.root!.duration).toBe(4)
  })

  it("inserts into an empty single-line root", () => {
    const html = `<div data-composition-id="m" data-duration="5"></div>`
    const source = buildClipHtml({ kind: "audio", id: "vo", src: "assets/vo.wav", start: 0, duration: 3, track: 0 })
    const result = applyOps(html, [{ type: "insert", html: source }])
    expect(result.html).toBe(
      `<div data-composition-id="m" data-duration="3"><audio id="vo" class="clip" src="assets/vo.wav" data-start="0" data-duration="3" data-track-index="0" data-volume="1"></audio></div>`
    )
  })

  it("indents a first child relative to the root's closing tag", () => {
    const html = `<body>\n  <div data-composition-id="m" data-duration="5">\n  </div>\n</body>`
    const source = buildClipHtml({ kind: "image", id: "pic", src: "assets/p.png", start: 0, duration: 3, track: 0 })
    const result = applyOps(html, [{ type: "insert", html: source }])
    expect(result.html).toContain(`data-duration="3">\n    <img id="pic"`)
    expect(result.html).toContain(` />\n  </div>\n</body>`)
  })

  it("builds video with audio declared", () => {
    expect(
      buildClipHtml({ kind: "video", id: "v", src: "a.mp4", start: 0, duration: 1, track: 0, hasAudio: true, mediaStart: 1.5 })
    ).toBe(
      `<video id="v" class="clip" src="a.mp4" data-start="0" data-duration="1" data-track-index="0" data-media-start="1.5" data-has-audio="true" playsinline style="position:absolute; left:0; top:0; width:100%; height:100%; object-fit:contain"></video>`
    )
  })
})

describe("uniqueId", () => {
  it("returns a clean base untouched and counts up when taken", () => {
    expect(uniqueId([], "intro")).toBe("intro")
    expect(uniqueId(["intro"], "intro")).toBe("intro-2")
    expect(uniqueId(["intro", "intro-2"], "intro-2")).toBe("intro-3")
  })

  it("turns a file name into a valid id", () => {
    expect(uniqueId([], "My Clip (final).mp4")).toBe("my-clip-final-mp4")
    expect(uniqueId([], "2024 recap")).toBe("clip-2024-recap")
    expect(uniqueId([], "***")).toBe("clip")
  })
})

describe("timeline arithmetic", () => {
  const composition = parseComposition(FILM, {
    mediaDurations: { "assets/interview.mp4": 20, "assets/music.mp3": 60 },
  })
  const { clips } = composition
  const byId = (id: string): Clip => clips.find((c) => c.id === id)!

  it("moves a clip and snaps it to the frame grid", () => {
    const result = resolveMove({ clips, moving: new Set(["title"]), deltaSeconds: 1.017, deltaTracks: 0, fps: 30 })
    expect(result.moved).toBe(true)
    expect(result.placements).toEqual([{ key: "title", start: 1.533, track: 1 }])
  })

  it("stops a move at 0 and at track 0", () => {
    const result = resolveMove({ clips, moving: new Set(["title"]), deltaSeconds: -9, deltaTracks: -5, fps: 30 })
    // Track 0 is occupied from 0 to 10, so the clip slides to the first gap.
    expect(result.placements).toEqual([{ key: "title", start: 10, track: 0 }])
  })

  it("slides a single clip into the nearest gap", () => {
    const result = resolveMove({ clips, moving: new Set(["logo"]), deltaSeconds: -3, deltaTracks: 0, fps: 30 })
    expect(result.placements).toEqual([{ key: "logo", start: 6, track: 0 }])
    expect(result.moved).toBe(false)
  })

  it("moves a group together and leaves it alone when it would collide", () => {
    const moving = new Set(["a-roll", "logo"])
    const ok = resolveMove({ clips, moving, deltaSeconds: 2, deltaTracks: 3, fps: 30 })
    expect(ok.placements).toEqual([
      { key: "a-roll", start: 2, track: 3 },
      { key: "logo", start: 8, track: 3 },
    ])
    const blocked = resolveMove({ clips, moving, deltaSeconds: 0, deltaTracks: 2, fps: 30 })
    expect(blocked.moved).toBe(false)
    expect(blocked.placements.map((p) => p.track)).toEqual([0, 0])
  })

  it("finds free space", () => {
    expect(nearestFreeStart(clips, 0, 3, 2, new Set())).toBe(10)
    expect(nearestFreeStart(clips, 1, 0, 0.5, new Set())).toBe(0)
    expect(nearestFreeStart(clips, 1, 0.2, 1, new Set())).toBe(4.5)
    expect(firstFreeTrack(clips, 0, 5)).toBe(3)
    expect(firstFreeTrack(clips, 12, 14)).toBe(0)
  })

  it("trims a left edge and moves the in-point with it", () => {
    expect(trimStart(clips, byId("a-roll"), 1, 30)).toEqual({ start: 1, duration: 5, mediaStart: 3.5 })
  })

  it("can't trim left past the first frame of the source", () => {
    const later = { ...byId("a-roll"), start: 4, end: 10 }
    // 2.5 s of source sit before the in-point, so the edge stops 2.5 s earlier.
    expect(trimStart([later], later, 0, 30)).toEqual({ start: 1.5, duration: 8.5, mediaStart: 0 })
  })

  it("can't trim left into the previous clip, or to nothing", () => {
    expect(trimStart(clips, byId("logo"), 2, 30).start).toBe(6)
    const tiny = trimStart(clips, byId("logo"), 99, 30)
    expect(tiny.duration).toBeCloseTo(1 / 30, 3)
  })

  it("trims a right edge up to the next clip and the end of the source", () => {
    expect(trimEnd(clips, byId("a-roll"), 9, 30).duration).toBe(6)
    const alone = byId("a-roll")
    // 20 s source, in-point 2.5: at most 17.5 s can play.
    expect(trimEnd([alone], alone, 99, 30).duration).toBe(17.5)
    expect(trimEnd(clips, byId("title"), 0, 30).duration).toBeCloseTo(1 / 30, 3)
    expect(trimEnd(clips, byId("title"), 99, 30).duration).toBe(98.5)
  })

  it("snaps to the nearest target in range", () => {
    expect(snap([2.95, 6.9], [3, 7.5], 0.1)).toEqual({ adjust: 0.04999999999999982, target: 3 })
    expect(snap([2.5], [3], 0.1)).toEqual({ adjust: 0, target: null })
    expect(snap([2.98, 6.99], [3, 7], 0.1).target).toBe(7)
  })

  it("lists the clips under the playhead", () => {
    expect(clipsAt(composition, 3).map((c) => c.id)).toEqual(["a-roll", "music", "title"])
    expect(clipsAt(composition, 6).map((c) => c.id)).toEqual(["music"])
  })
})

describe("layer order", () => {
  const stack = (html: string): Record<string, number | null> =>
    Object.fromEntries(parseComposition(html).clips.map((clip) => [clip.id, clip.zIndex]))

  const LAYERS = `<div data-composition-id="m" data-duration="5">
  <video id="a" class="clip" src="a.mp4" data-start="0" data-duration="5" data-track-index="0" style="position:absolute; z-index:1"></video>
  <img id="b" class="clip" src="b.png" data-start="0" data-duration="5" data-track-index="1" style="z-index: 2; opacity:.5" />
  <div id="c" class="clip" data-start="0" data-duration="5" data-track-index="2" style="position:absolute;z-index:3">Title</div>
  <audio id="music" class="clip" src="m.mp3" data-start="0" data-duration="5" data-track-index="3"></audio>
</div>`

  it("reads the inline z-index of each clip", () => {
    expect(stack(LAYERS)).toEqual({ a: 1, b: 2, c: 3, music: null })
  })

  it("rewrites only the z-index declaration", () => {
    expect(withInlineZIndex("position:absolute; z-index:1", 7)).toBe("position:absolute; z-index:7")
    expect(withInlineZIndex("z-index: 2; opacity:.5", 7)).toBe("z-index:7; opacity:.5")
    expect(withInlineZIndex("color:red", 7)).toBe("color:red; z-index:7")
    expect(withInlineZIndex("color:red;", 7)).toBe("color:red; z-index:7")
    expect(withInlineZIndex("", 7)).toBe("z-index:7")
  })

  it("brings a clip in front of everything", () => {
    const ops = restackOps(parseComposition(LAYERS).clips, ["a"], "front")
    expect(ops).toEqual([{ type: "set", id: "a", zIndex: 4 }])
    const result = applyOps(LAYERS, ops)
    expect(result.failures).toEqual([])
    expect(stack(result.html)).toEqual({ a: 4, b: 2, c: 3, music: null })
    expect(result.html).toContain('style="position:absolute; z-index:4"')
  })

  it("sends a clip behind everything, making room rather than going negative", () => {
    const ops = restackOps(parseComposition(LAYERS).clips, ["c"], "back")
    const result = applyOps(LAYERS, ops)
    expect(stack(result.html)).toEqual({ a: 2, b: 3, c: 1, music: null })
    const again = restackOps(parseComposition(result.html).clips, ["a"], "back")
    expect(stack(applyOps(result.html, again).html)).toEqual({ a: 1, b: 4, c: 2, music: null })
  })

  it("does nothing when the clip is already there, or is only sound", () => {
    const clips = parseComposition(LAYERS).clips
    expect(restackOps(clips, ["c"], "front")).toEqual([])
    expect(restackOps(clips, ["a"], "back")).toEqual([])
    expect(restackOps(clips, ["music"], "front")).toEqual([])
  })

  it("keeps the order among clips moved together", () => {
    const ops = restackOps(parseComposition(LAYERS).clips, ["a", "b"], "front")
    expect(stack(applyOps(LAYERS, ops).html)).toEqual({ a: 4, b: 5, c: 3, music: null })
  })

  it("gives a clip styled elsewhere an inline order when asked", () => {
    const html = `<div data-composition-id="m" data-duration="5">
  <div id="x" class="clip" data-start="0" data-duration="5" data-track-index="0">X</div>
  <img id="y" class="clip" src="y.png" data-start="0" data-duration="5" data-track-index="1" style="z-index:5" />
</div>`
    const ops = restackOps(parseComposition(html).clips, ["x"], "front")
    const result = applyOps(html, ops)
    expect(stack(result.html)).toEqual({ x: 6, y: 5 })
    expect(result.html).toContain('<div id="x" class="clip" data-start="0" data-duration="5" data-track-index="0" style="z-index:6">')
  })
})
