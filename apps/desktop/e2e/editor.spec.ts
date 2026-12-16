import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "./app"
import { MEDIA } from "./media"

test("opens on the launcher and reports on Claude Code", async ({ chop }) => {
  const { page } = chop
  await expect(page.getByTestId("launcher")).toBeVisible()
  await expect(page.getByTestId("new-project")).toBeVisible()
  // Whether Claude Code is installed or not, the launcher says which.
  await expect(page.getByTestId("claude-status")).toBeVisible()
  await expect(page.getByTestId("claude-status")).not.toContainText("Checking", { timeout: 60_000 })
})

test("creates a project as a plain folder and opens the editor", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Night Market")
  const dir = chop.projectDir("Night Market")
  expect(existsSync(join(dir, "index.html"))).toBe(true)
  expect(readFileSync(join(dir, "index.html"), "utf8")).toContain("data-composition-id")

  await expect(page.getByTestId("chat")).toBeVisible()
  await expect(page.getByTestId("stage")).toBeVisible()
  await expect(page.getByTestId("timecode")).toContainText("0:00.00")
  const state = await chop.snapshot()
  expect(state.clips).toEqual([])
  expect(state.issues).toBe(0)
})

test("imports media and refuses files it can't use", async ({ chop }) => {
  await chop.newProject("Imports")
  const result = await chop.importMedia([MEDIA.street, MEDIA.drums, MEDIA.poster, MEDIA.notes])
  expect(result.assets).toHaveLength(3)
  expect(result.skipped).toEqual(["notes.txt"])
  expect((await chop.snapshot()).media.sort()).toEqual(["drums.m4a", "poster.png", "street.mp4"])
  // The files are copied in, so the project folder stands on its own.
  expect(existsSync(join(chop.projectDir("Imports"), "assets", "street.mp4"))).toBe(true)
})

test("keeps what Chop made apart from what was imported", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Folders")
  await chop.importMedia([MEDIA.street])
  // What an agent turn does when it needs a file of its own: it writes to generated/.
  const made = join(chop.projectDir("Folders"), "generated")
  mkdirSync(made, { recursive: true })
  copyFileSync(MEDIA.drums, join(made, "music.m4a"))

  const section = page.getByTestId("media-generated")
  await expect(section.getByTestId("media-item")).toHaveText(/music\.m4a/, { timeout: 10_000 })
  await expect(page.getByTestId("media-item")).toHaveCount(2)
  // The tab counts their media only, and the imported folder is as they left it.
  await expect(page.getByTestId("tab-media")).toHaveText("Media 1")
  expect(existsSync(join(chop.projectDir("Folders"), "assets", "music.m4a"))).toBe(false)

  // It is still media: it goes on the timeline like anything else.
  await chop.addToTimeline("music.m4a")
  expect((await chop.clip("music")).duration).toBeCloseTo(9, 0)
})

test("still shows clip thumbnails after a project is closed and opened again", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Thumbnails")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")
  // The status the picture behind the first thumbnail answers with, or null while there is none.
  const thumbnail = () =>
    page.evaluate(async () => {
      const tile = document.querySelector<HTMLElement>('[data-testid="filmstrip"] > div')
      const url = /url\("(.+?)"\)/.exec(tile?.style.backgroundImage ?? "")?.[1]
      return url ? (await fetch(url)).status : null
    })
  await expect.poll(thumbnail, { timeout: 20_000 }).toBe(200)

  await page.evaluate(() => (window as any).chop.invoke("project:close"))
  await page.getByTestId("launcher").waitFor()
  await page.evaluate((dir) => (window as any).chop.invoke("project:open", dir), chop.projectDir("Thumbnails"))
  await page.getByTestId("timeline").waitFor()
  await expect.poll(thumbnail, { timeout: 20_000 }).toBe(200)
})

test("clears the drop outline wherever the files land", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Drop Zone")
  const outline = page.getByTestId("drop-outline")
  // Stands in for a drag out of Finder: same events, same "Files" type.
  const files = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(["x"], "clip.mp4", { type: "video/mp4" }))
    return transfer
  })
  const drag = (target: string, type: string, init: Record<string, unknown> = {}) =>
    page.getByTestId(target).dispatchEvent(type, { dataTransfer: files, ...init })

  // The media bin and the timeline take the drop themselves; the chat lets it
  // fall through to the window.
  for (const target of ["media-bin", "timeline-scroller", "chat"]) {
    await drag("chat", "dragenter")
    await drag("chat", "dragover")
    await expect(outline).toBeVisible()
    await drag(target, "dragover")
    await drag(target, "drop")
    await expect(outline).toBeHidden()
  }

  // Dragging back out of the window, or giving up, clears it too.
  await drag("chat", "dragover")
  await expect(outline).toBeVisible()
  await drag("chat", "dragleave", { relatedTarget: null })
  await expect(outline).toBeHidden()

  // Dragging something that isn't a file never shows it.
  const text = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.setData("text/plain", "hello")
    return transfer
  })
  await page.getByTestId("chat").dispatchEvent("dragover", { dataTransfer: text })
  await expect(outline).toBeHidden()
})

test("edits clips on the timeline: add, move, trim, split, delete, undo", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Editing")
  await chop.importMedia([MEDIA.street, MEDIA.drums])

  await chop.addToTimeline("street.mp4")
  await chop.addToTimeline("drums.m4a")
  let state = await chop.snapshot()
  expect(state.clips.map((clip) => [clip.id, clip.kind, clip.start, clip.duration, clip.track])).toEqual([
    ["street", "video", 0, 6, 0],
    ["drums", "audio", 0, 9, 1],
  ])
  // The project is as long as its clips, not the blank template's ten seconds.
  expect(state.duration).toBe(9)
  const pps = state.pxPerSecond

  // Move the video a second and a half later.
  await chop.dragClip("street", "body", 1.5 * pps)
  await expect.poll(async () => (await chop.clip("street")).start).toBeCloseTo(1.5, 1)
  expect((await chop.snapshot()).undo).toMatch(/move/i)

  // Trim a second off its head: the start moves, the source offset follows.
  const moved = await chop.clip("street")
  await chop.dragClip("street", "start", 1 * pps)
  await expect.poll(async () => (await chop.clip("street")).mediaStart).toBeCloseTo(1, 1)
  const trimmed = await chop.clip("street")
  expect(trimmed.start).toBeCloseTo(moved.start + 1, 1)
  expect(trimmed.duration).toBeCloseTo(moved.duration - 1, 1)

  // Trim a second off its tail.
  await chop.dragClip("street", "end", -1 * pps)
  await expect.poll(async () => (await chop.clip("street")).duration).toBeCloseTo(4, 1)

  // A clip can't be stretched past the end of its source.
  await chop.dragClip("street", "end", 5 * pps)
  await expect.poll(async () => (await chop.clip("street")).duration).toBeCloseTo(5, 1)

  // Split the audio at the playhead.
  await chop.clipLocator("drums").click()
  await chop.seek(4)
  await page.keyboard.press("s")
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(3)
  state = await chop.snapshot()
  const halves = state.clips.filter((clip) => clip.kind === "audio").sort((a, b) => a.start - b.start)
  expect(halves.map((clip) => [clip.start, clip.duration, clip.mediaStart])).toEqual([
    [0, 4, 0],
    [4, 5, 4],
  ])
  expect(state.selection).toEqual([halves[1]!.key])

  // Delete the second half, then walk the history back and forth.
  await page.keyboard.press("Backspace")
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(2)
  await page.getByTestId("undo").click()
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(3)
  await page.getByTestId("undo").click()
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(2)
  await page.getByTestId("redo").click()
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(3)

  // Everything above landed in the file on disk.
  const html = readFileSync(join(chop.projectDir("Editing"), "index.html"), "utf8")
  expect(html).toContain('id="drums-2"')
  expect((await chop.snapshot()).issues).toBe(0)
})

test("shows the frame and time an edge lands on while it is dragged", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Trim tip")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")
  const pps = (await chop.snapshot()).pxPerSecond
  const box = (await chop.clipLocator("street").boundingBox())!
  const y = box.y + box.height / 2
  const tip = page.getByTestId("trim-frame")

  // Hold the end two seconds in: the preview names the new end and length, and shows that frame.
  await page.keyboard.down("Alt")
  await page.mouse.move(box.x + box.width - 3, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 3 - 2 * pps, y, { steps: 6 })
  await expect(tip).toContainText("Ends at 0:04.00")
  await expect(tip).toContainText("4s long")
  // It is laid over the preview itself, not floated beside the clip.
  await expect(page.getByTestId("stage").getByTestId("trim-frame")).toHaveCount(1)
  // One frame before the cut is the last one the clip shows.
  await expect
    .poll(() => tip.locator("video").evaluate((video: HTMLVideoElement) => video.currentTime))
    .toBeCloseTo(4 - 1 / 30, 2)

  // Letting go of the gesture gives the preview back and leaves the clip alone.
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await page.keyboard.up("Alt")
  await expect(tip).toHaveCount(0)
  expect((await chop.clip("street")).duration).toBe(6)
})

test("moves a clip to another lane without overlapping", async ({ chop }) => {
  await chop.newProject("Lanes")
  await chop.importMedia([MEDIA.street, MEDIA.lanterns])
  await chop.addToTimeline("street.mp4")
  await chop.addToTimeline("lanterns.mp4")
  expect((await chop.clip("lanterns")).track).toBe(1)

  const from = await chop.clipLocator("lanterns").boundingBox()
  const to = await chop.clipLocator("street").boundingBox()
  // Dropped onto the occupied lane, it has to land clear of the clip already there.
  await chop.dragClip("lanterns", "body", 0, to!.y - from!.y)
  await expect.poll(async () => (await chop.clip("lanterns")).track).toBe(0)
  const street = await chop.clip("street")
  const lanterns = await chop.clip("lanterns")
  const overlap = lanterns.start < street.start + street.duration && street.start < lanterns.start + lanterns.duration
  expect(overlap).toBe(false)
})

test("changes which clip is in front", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Layers")
  await chop.importMedia([MEDIA.street, MEDIA.poster])
  await chop.addToTimeline("street.mp4")
  await chop.addToTimeline("poster.png")
  // The newest clip starts out in front.
  expect((await chop.clip("poster")).zIndex).toBeGreaterThan((await chop.clip("street")).zIndex!)

  await chop.clipLocator("street").click()
  await page.getByTestId("bring-to-front").click()
  await expect
    .poll(async () => (await chop.clip("street")).zIndex! > (await chop.clip("poster")).zIndex!)
    .toBe(true)
  expect((await chop.snapshot()).undo).toBe("Bring to front")

  await page.getByTestId("send-to-back").click()
  await expect
    .poll(async () => (await chop.clip("street")).zIndex! < (await chop.clip("poster")).zIndex!)
    .toBe(true)
  expect((await chop.clip("street")).zIndex).toBeGreaterThan(0)
  expect((await chop.snapshot()).issues).toBe(0)
})

test("follows the appearance setting", async ({ chop }) => {
  const { page } = chop
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const set = (theme: string) =>
    page.evaluate((value) => (window as any).__chop.useApp.getState().setSettings({ theme: value }), theme)
  await set("light")
  await expect.poll(background).toBe("rgb(236, 234, 228)")
  await set("dark")
  await expect.poll(background).toBe("rgb(14, 14, 13)")
})

test("plays, pauses and scrubs", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Playback")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")

  await page.getByTestId("play").click()
  await expect.poll(async () => (await chop.snapshot()).playhead, { timeout: 15_000 }).toBeGreaterThan(1)
  expect((await chop.snapshot()).playing).toBe(true)
  await page.keyboard.press("Space")
  await expect.poll(async () => (await chop.snapshot()).playing).toBe(false)
  const paused = (await chop.snapshot()).playhead
  await page.waitForTimeout(500)
  expect((await chop.snapshot()).playhead).toBe(paused)

  // Clicking the ruler moves the playhead there.
  const ruler = await page.getByTestId("ruler").boundingBox()
  const { pxPerSecond } = await chop.snapshot()
  const origin = await chop.clipLocator("street").boundingBox()
  await page.mouse.click(origin!.x + 3 * pxPerSecond, ruler!.y + ruler!.height / 2)
  await expect.poll(async () => (await chop.snapshot()).playhead).toBeCloseTo(3, 1)
  await expect(page.getByTestId("timecode")).toContainText("0:03.00")

  await page.keyboard.press("Home")
  await expect.poll(async () => (await chop.snapshot()).playhead).toBe(0)
  await page.keyboard.press("ArrowRight")
  await expect.poll(async () => (await chop.snapshot()).playhead).toBeCloseTo(1 / 30, 3)
})

test("moves the playhead from the ruler and selects with a box in the lanes", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Pointer")
  await chop.importMedia([MEDIA.street, MEDIA.lanterns, MEDIA.drums])
  // street 0 to 6 and lanterns 6 to 10 share the first lane; drums runs 0 to 9 on the second.
  await chop.addToTimeline("street.mp4")
  await chop.seek(6)
  await chop.addToTimeline("lanterns.mp4")
  await chop.seek(0)
  await chop.addToTimeline("drums.m4a")
  await chop.seek(2)

  const ruler = (await page.getByTestId("ruler").boundingBox())!
  const street = (await chop.clipLocator("street").boundingBox())!
  const lanterns = (await chop.clipLocator("lanterns").boundingBox())!
  const drums = (await chop.clipLocator("drums").boundingBox())!
  const { pxPerSecond } = await chop.snapshot()
  const x = (seconds: number): number => street.x + seconds * pxPerSecond

  // Over the ruler, a ghost shows where a click would land, and says when that is.
  await page.mouse.move(x(4), ruler.y + ruler.height / 2)
  await expect(page.getByTestId("ghost-playhead")).toContainText("0:04.00")
  expect((await chop.snapshot()).playhead).toBe(2)
  // The ruler leans towards the pointer: the ticks under it stand taller than any do at rest.
  const tallestTick = () =>
    page
      .getByTestId("ruler-ticks")
      .evaluate((ticks) =>
        Math.max(...Array.from(ticks.querySelectorAll(".ruler-tick"), (tick) => tick.getBoundingClientRect().height))
      )
  await expect.poll(tallestTick).toBeGreaterThan(10)
  // Near the end of a clip it is drawn to the cut.
  await page.mouse.move(x(6) + 3, ruler.y + ruler.height / 2)
  await expect(page.getByTestId("ghost-playhead")).toContainText("0:06.00")
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(async () => (await chop.snapshot()).playhead).toBe(6)
  // Off the ruler there is no ghost, and the ticks settle back.
  await page.mouse.move(x(4), street.y + street.height / 2)
  await expect(page.getByTestId("ghost-playhead")).toHaveCount(0)
  await expect.poll(tallestTick).toBe(8)

  // A click in a gap lets go of the selection and leaves the playhead alone.
  await chop.clipLocator("street").click()
  expect((await chop.snapshot()).selection).toHaveLength(1)
  const gap = { x: x(10.5), y: street.y + street.height / 2 }
  await page.mouse.click(gap.x, gap.y)
  await expect.poll(async () => (await chop.snapshot()).selection).toEqual([])
  expect((await chop.snapshot()).playhead).toBe(6)

  // Dragging from the gap draws a box, and whatever it touches is selected.
  await page.mouse.move(gap.x, gap.y)
  await page.mouse.down()
  await page.mouse.move(lanterns.x + 20, gap.y + 6, { steps: 4 })
  await expect(page.getByTestId("marquee")).toBeVisible()
  await expect.poll(async () => (await chop.snapshot()).selection.length).toBe(1)
  await page.mouse.move(lanterns.x + 20, drums.y + drums.height / 2, { steps: 4 })
  await expect.poll(async () => (await chop.snapshot()).selection.length).toBe(2)
  await page.mouse.up()
  await expect(page.getByTestId("marquee")).toHaveCount(0)
  const picked = (await chop.snapshot()).selection
  expect(picked).toContain((await chop.clip("lanterns")).key)
  expect(picked).toContain((await chop.clip("drums")).key)
  expect((await chop.snapshot()).playhead).toBe(6)

  // With Shift held, a box adds to what is selected; Escape puts it back as it was.
  await page.keyboard.down("Shift")
  await page.mouse.move(x(3), drums.y + drums.height / 2 + 54)
  await page.mouse.down()
  await page.mouse.move(x(3) + 8, gap.y, { steps: 4 })
  await expect.poll(async () => (await chop.snapshot()).selection.length).toBe(3)
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await page.keyboard.up("Shift")
  await expect.poll(async () => (await chop.snapshot()).selection.length).toBe(2)
})

test("plays the sound itself, at the speed of the clock", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Sound")
  await chop.importMedia([MEDIA.street, MEDIA.drums])
  await chop.addToTimeline("street.mp4")
  await chop.addToTimeline("drums.m4a")
  const engine = () => page.evaluate(() => (window as any).__chop.playback.inspect())
  // Both files decode, and the preview hands both clips over.
  await expect.poll(async () => (await engine()).voices, { timeout: 20_000 }).toBe(2)

  await chop.seek(1)
  await page.keyboard.press("Space")
  await expect.poll(async () => (await engine()).level, { timeout: 10_000 }).toBeGreaterThan(0.01)
  expect((await engine()).clock).toBe("audio")
  // The playhead waits for the sound to reach the speakers before it moves.
  await expect.poll(async () => (await chop.snapshot()).playhead, { timeout: 10_000 }).toBeGreaterThan(1.1)

  // A second of wall time is a second on the playhead: nothing runs fast to catch up.
  const pace = await page.evaluate(async () => {
    const editor = (window as any).__chop.useEditor
    const from = { time: editor.getState().playhead, at: performance.now() }
    await new Promise((done) => setTimeout(done, 2000))
    return (editor.getState().playhead - from.time) / ((performance.now() - from.at) / 1000)
  })
  expect(pace).toBeGreaterThan(0.97)
  expect(pace).toBeLessThan(1.03)

  // Whatever the preview is playing is silent: the sound is Chop's alone.
  const preview = page.frames().find((frame) => frame.url().includes("chop-preview"))!
  const media = await preview.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLMediaElement>("video, audio"))
      .filter((element) => !element.paused)
      .map((element) => ({ id: element.id, muted: element.muted }))
  )
  expect(media.length).toBeGreaterThan(0)
  expect(media.filter((element) => !element.muted)).toEqual([])

  await page.keyboard.press("Space")
  await expect.poll(async () => (await engine()).sounding).toBe(0)
  await expect.poll(async () => (await engine()).level).toBeLessThan(0.001)
  // It rests on a frame.
  const rested = (await chop.snapshot()).playhead
  expect(Math.abs(rested * 30 - Math.round(rested * 30))).toBeLessThan(1e-6)

  // Playing to the end stops there.
  await chop.seek((await chop.snapshot()).duration - 0.5)
  await page.keyboard.press("Space")
  await expect.poll(async () => (await chop.snapshot()).playing, { timeout: 10_000 }).toBe(false)
  expect((await chop.snapshot()).playhead).toBe((await chop.snapshot()).duration)
})

test("edits a clip through the inspector", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Inspector")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")

  await chop.clipLocator("street").click()
  await expect(page.getByTestId("inspector-clip")).toBeVisible()
  const start = page.getByTestId("field-start")
  await start.fill("2")
  await start.press("Enter")
  await expect.poll(async () => (await chop.clip("street")).start).toBe(2)

  const length = page.getByTestId("field-length")
  await length.fill("3.5")
  await length.press("Enter")
  await expect.poll(async () => (await chop.clip("street")).duration).toBe(3.5)

  // Nonsense is put back rather than applied.
  await start.fill("soon")
  await start.press("Enter")
  await expect(start).toHaveValue("2")
  expect((await chop.clip("street")).start).toBe(2)
})

test("picks up edits made to index.html outside the app", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Outside")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")

  // This is how the agent works too: it edits the file and Chop follows.
  const file = join(chop.projectDir("Outside"), "index.html")
  const html = readFileSync(file, "utf8")
  const title = `<div id="title" class="clip" data-start="1" data-duration="2" data-track-index="1" style="position:absolute; inset:0; display:grid; place-items:center; color:#fff; font-size:120px">Hello</div>`
  const at = html.lastIndexOf("</video>") + "</video>".length
  writeFileSync(file, `${html.slice(0, at)}\n      ${title}${html.slice(at)}`)

  await expect.poll(async () => (await chop.snapshot()).clips.map((clip) => clip.id)).toEqual(["street", "title"])
  const added = await chop.clip("title")
  expect([added.kind, added.start, added.duration, added.track]).toEqual(["text", 1, 2, 1])
  await expect(chop.clipLocator("title")).toBeVisible()

  // An outside edit is one step in the history like any other.
  await page.getByTestId("undo").click()
  await expect.poll(async () => (await chop.snapshot()).clips.map((clip) => clip.id)).toEqual(["street"])
  expect(readFileSync(file, "utf8")).not.toContain('id="title"')
})

test("reports a broken composition instead of failing", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Broken")
  const file = join(chop.projectDir("Broken"), "index.html")
  writeFileSync(file, "<html><body><p>No composition here</p></body></html>")
  await expect.poll(async () => (await chop.snapshot()).issues).toBeGreaterThan(0)
  await expect(page.getByTestId("issues")).toBeVisible()
  await expect(page.getByTestId("editor")).toBeVisible()
})

test("remembers projects and reopens them after a restart", async ({ chop }) => {
  await chop.newProject("Keeper")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")
  await chop.dragClip("street", "body", 2 * (await chop.snapshot()).pxPerSecond)
  await expect.poll(async () => (await chop.clip("street")).start).toBeCloseTo(2, 1)
  const before = await chop.clip("street")

  await chop.relaunch()
  const { page } = chop
  await expect(page.getByTestId("launcher")).toBeVisible()
  await expect(page.getByTestId("recent-project")).toHaveCount(1)
  await expect(page.getByTestId("recent-project")).toContainText("Keeper")
  await page.getByTestId("recent-project").click()
  await page.getByTestId("editor").waitFor()
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(1)
  expect(await chop.clip("street")).toEqual(before)
})
