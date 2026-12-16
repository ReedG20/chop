import { expect, test } from "./app"
import { MEDIA } from "./media"

/** Puts a file on the timeline without the editor, the way Chop's own edits arrive. */
async function addClip(page: import("@playwright/test").Page, assetPath: string, start = 0): Promise<void> {
  await page.evaluate((args) => (window as any).chop.invoke("project:add-clip", args), { assetPath, start })
}

test("opens a new project as a conversation and brings the preview in when there is something to watch", async ({
  chop,
}) => {
  const { page } = chop
  await chop.newProject("Agent first", { editor: false })
  const view = page.viewportSize() ?? (await page.evaluate(() => ({ width: innerWidth, height: innerHeight })))

  // Just the chat: no timeline, and the preview and its strip wait out of sight.
  expect(await chop.arrangement()).toBe("chat")
  await expect(page.getByTestId("greeting")).toContainText("What are we making?")
  await expect(page.getByTestId("timeline")).toHaveCount(0)
  await expect(page.getByTestId("stage")).not.toBeInViewport()
  await expect(page.getByTestId("strip")).not.toBeInViewport()
  expect((await page.getByTestId("chat").boundingBox())!.width).toBeGreaterThan(view.width - 20)

  // With nothing to watch there are two places to be, and this is the first of them.
  await expect(page.getByTestId("view-chat")).toHaveAttribute("aria-checked", "true")
  await expect(page.getByTestId("view-watch")).toHaveCount(0)
  await expect(page.getByTestId("view-edit")).toBeVisible()

  // Before anything is made, the project's media is laid out under the message box, and
  // nowhere else: not in the message box, and not yet behind a button in the title bar.
  const media = page.getByTestId("media-under-message")
  await expect(media.getByTestId("import-media")).toBeVisible()
  await expect(page.getByTestId("media-button")).toHaveCount(0)
  const box = (await page.getByTestId("composer").boundingBox())!
  expect((await media.boundingBox())!.y).toBeGreaterThan(box.y + box.height)
  await page.evaluate((files) => (window as any).chop.invoke("project:import", files), [MEDIA.street, MEDIA.drums])
  await expect(media.getByTestId("media-item")).toHaveCount(2)
  await expect(page.getByTestId("media-popover")).toHaveCount(0)
  // From there a file can be named in the message.
  await page.getByTestId("composer").fill("Open with")
  const street = media.getByTestId("media-item").filter({ hasText: "street.mp4" })
  await street.hover()
  await street.getByTestId("mention-media").click()
  await expect(page.getByTestId("composer")).toHaveValue("Open with street.mp4 ")
  await expect(page.getByTestId("composer")).toBeFocused()

  // A file attached to the message goes with the message, and is not added to the project's media.
  await page.getByTestId("attach-input").setInputFiles([MEDIA.notes, MEDIA.poster])
  await expect(page.getByTestId("attachment")).toHaveCount(2)
  await expect(page.getByTestId("attachments")).toContainText("notes.txt")
  expect((await chop.snapshot()).media).toHaveLength(2)
  await expect(page.getByTestId("send")).toBeEnabled()
  await page.getByTestId("attachment").filter({ hasText: "notes.txt" }).getByTestId("remove-attachment").click()
  await expect(page.getByTestId("attachment")).toHaveCount(1)
  await page.getByTestId("attachment").getByTestId("remove-attachment").click()
  await expect(page.getByTestId("attachments")).toHaveCount(0)

  // A file dragged over the window can go either way, and both places say which they are.
  const drag = (testid: string, type: string) =>
    page.evaluate(
      ([id, kind]) => {
        const data = new DataTransfer()
        data.items.add(new File(["x"], "reference.png", { type: "image/png" }))
        document
          .querySelector(`[data-testid="${id}"]`)!
          .dispatchEvent(new DragEvent(kind!, { bubbles: true, cancelable: true, dataTransfer: data }))
      },
      [testid, type]
    )
  await drag("chat", "dragover")
  await expect(page.getByTestId("drop-outline")).toContainText("Drop to add to this project's media")
  await expect(page.getByTestId("message-box")).toContainText("Drop here to attach to your message")
  await drag("message-box", "dragover")
  await expect(page.getByTestId("drop-outline")).not.toContainText("media")
  await drag("message-box", "drop")
  await expect(page.getByTestId("attachment")).toHaveText(/reference\.png/)
  await expect(page.getByTestId("drop-outline")).toHaveCount(0)
  expect((await chop.snapshot()).media).toHaveLength(2)
  await page.getByTestId("attachment").getByTestId("remove-attachment").click()
  expect(await chop.arrangement()).toBe("chat")

  // The first clip is something to watch.
  await addClip(page, "assets/street.mp4")
  await expect.poll(() => chop.arrangement()).toBe("watch")
  await expect(page.getByTestId("stage")).toBeInViewport()
  await expect(page.getByTestId("strip")).toBeInViewport()
  const chat = (await page.getByTestId("chat").boundingBox())!
  const stage = (await page.getByTestId("stage").boundingBox())!
  expect(stage.x).toBeGreaterThan(chat.x + chat.width)
  // The chat keeps the larger share.
  expect(chat.width).toBeGreaterThan(400)
  await expect(page.getByTestId("greeting")).toContainText("What should change?")
  // With something made, the media steps back to its place by the project's name.
  await expect(page.getByTestId("media-under-message")).toHaveCount(0)
  await expect(page.getByTestId("media-button")).toHaveText(/Media\s*2/)
  await page.getByTestId("media-button").click()
  await expect(page.getByTestId("media-popover").getByTestId("media-item")).toHaveCount(2)
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("media-popover")).toHaveCount(0)
  // Watching is now one of the places to be, and where the window is.
  await expect(page.getByTestId("view-watch")).toHaveAttribute("aria-checked", "true")

  // The strip is a small map of the timeline, and the way to move through the video.
  const map = (await page.getByTestId("timeline-map").boundingBox())!
  await page.mouse.click(map.x + map.width / 2, map.y + map.height / 2)
  await expect.poll(async () => (await chop.snapshot()).playhead).toBeCloseTo(3, 0)
  await expect(page.getByTestId("watch-timecode")).toContainText("/ 0:06.00")
  await page.getByTestId("watch-play").click()
  await expect.poll(async () => (await chop.snapshot()).playing).toBe(true)
  await page.getByTestId("watch-play").click()
  await expect.poll(async () => (await chop.snapshot()).playing).toBe(false)

  // What Chop did can be taken back from here.
  await page.getByTestId("watch-undo").click()
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(0)
  await expect.poll(() => chop.arrangement()).toBe("chat")
})

test("shrinks the preview into the title bar, and remembers that for the project", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Minimised", { editor: false })
  await page.evaluate((files) => (window as any).chop.invoke("project:import", files), [MEDIA.street])
  await addClip(page, "assets/street.mp4")
  await expect.poll(() => chop.arrangement()).toBe("watch")
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))

  await page.getByTestId("minimize-preview").click()
  expect(await chop.arrangement()).toBe("mini")
  await expect(page.getByTestId("mini-player")).toBeVisible()
  // The preview is still there, small, in the title bar; the chat has the window.
  await expect
    .poll(async () => {
      const box = (await page.getByTestId("stage").boundingBox())!
      return box.y + box.height < 48 && box.height > 16 && box.height < 40
    })
    .toBe(true)
  expect((await page.getByTestId("chat").boundingBox())!.width).toBeGreaterThan(view.width - 20)
  await expect(page.getByTestId("strip")).not.toBeInViewport()
  await expect(page.getByTestId("view-chat")).toHaveAttribute("aria-checked", "true")

  // From here the editor is one press away, and closing it comes straight back.
  await page.getByTestId("view-edit").click()
  expect(await chop.arrangement()).toBe("edit")
  await expect(page.getByTestId("timeline")).toBeVisible()
  await page.getByTestId("close-editor").click()
  expect(await chop.arrangement()).toBe("mini")
  // And from the editor, just the chat is one press away too.
  await page.getByTestId("view-edit").click()
  await page.getByTestId("view-chat").click()
  expect(await chop.arrangement()).toBe("mini")
  await expect(page.getByTestId("timeline")).toHaveCount(0)

  // Closing and reopening the project finds it the way it was left.
  await page.evaluate(() => (window as any).chop.invoke("project:close"))
  await page.getByTestId("launcher").waitFor()
  await page.evaluate((dir) => (window as any).chop.invoke("project:open", dir), chop.projectDir("Minimised"))
  await expect.poll(() => chop.arrangement()).toBe("mini")

  // Pressing the small preview brings it back.
  await page.getByTestId("stage-button").click()
  expect(await chop.arrangement()).toBe("watch")
  await expect(page.getByTestId("strip")).toBeInViewport()
  await expect(page.getByTestId("mini-player")).toHaveCount(0)
})

test("opens the strip into the full editor and folds it away again", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Unfolding", { editor: false })
  await page.evaluate((files) => (window as any).chop.invoke("project:import", files), [MEDIA.street])
  await addClip(page, "assets/street.mp4")
  await expect.poll(() => chop.arrangement()).toBe("watch")
  const select = (keys: string[]) =>
    page.evaluate((value) => (window as any).__chop.useEditor.getState().select(value), keys)
  const key = (await chop.clip("street")).key

  // With the editor closed, a stray key can't delete a clip nobody can see.
  await select([key])
  await page.getByTestId("stage-button").focus()
  await page.keyboard.press("Backspace")
  await page.keyboard.press("s")
  await page.waitForTimeout(300)
  expect((await chop.snapshot()).clips).toHaveLength(1)

  await page.getByTestId("open-editor").click()
  expect(await chop.arrangement()).toBe("edit")
  await expect(page.getByTestId("timeline")).toBeVisible()
  await expect(page.getByTestId("side-panel")).toBeInViewport()
  await expect(page.getByTestId("strip")).toHaveCount(0)
  await expect(chop.clipLocator("street")).toBeVisible()
  // The timeline sits where the strip was: under the preview.
  const stage = (await page.getByTestId("stage").boundingBox())!
  const timeline = (await page.getByTestId("timeline").boundingBox())!
  expect(timeline.y).toBeGreaterThan(stage.y + stage.height)
  expect(timeline.height).toBeGreaterThan(190)

  await page.getByTestId("close-editor").click()
  expect(await chop.arrangement()).toBe("watch")
  await expect(page.getByTestId("timeline")).toHaveCount(0)
  await expect(page.getByTestId("strip")).toBeInViewport()

  // The title bar opens it too, and there the same keys do edit.
  await page.getByTestId("view-edit").click()
  expect(await chop.arrangement()).toBe("edit")
  await expect(page.getByTestId("view-edit")).toHaveAttribute("aria-checked", "true")
  await select([key])
  await page.getByTestId("timeline-scroller").focus()
  await page.keyboard.press("Backspace")
  await expect.poll(async () => (await chop.snapshot()).clips.length).toBe(0)
  // Nothing left to watch, but the editor stays open while it is being used.
  expect(await chop.arrangement()).toBe("edit")
})

test("opens the timeline at a scale that fits where it lands, and keeps one the person chose", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Scale", { editor: false })
  await page.evaluate((files) => (window as any).chop.invoke("project:import", files), [MEDIA.street])
  await addClip(page, "assets/street.mp4")
  await expect.poll(() => chop.arrangement()).toBe("watch")
  const editor = () =>
    page.evaluate(() => {
      const { fit, pxPerSecond } = (window as any).__chop.useEditor.getState()
      return { fit, pxPerSecond }
    })
  // With the panels really moving, as they do for a person: the timeline starts
  // out the size of the strip and has to fit the size it is growing to.
  await page.evaluate(() => (window as any).__chop.useApp.setState({ testing: false }))

  await page.getByTestId("open-editor").click()
  await page.waitForTimeout(900)
  const timeline = (await page.getByTestId("timeline").boundingBox())!
  const clip = (await chop.clipLocator("street").boundingBox())!
  expect(timeline.width).toBeGreaterThan(500)
  // The whole six seconds, across most of the panel.
  expect(clip.width).toBeGreaterThan(timeline.width * 0.8)
  expect(clip.x + clip.width).toBeLessThan(timeline.x + timeline.width)
  expect((await editor()).fit).toBe(true)

  // Keys that zoom do nothing while the timeline is out of sight.
  await page.getByTestId("close-editor").click()
  await page.waitForTimeout(700)
  await page.getByTestId("stage-button").focus()
  await page.keyboard.press("=")
  expect((await editor()).fit).toBe(true)

  // A scale the person set is theirs: it is there when the editor comes back, and after a restart.
  await page.getByTestId("view-edit").click()
  await page.waitForTimeout(700)
  await page.getByTestId("timeline-scroller").focus()
  await page.keyboard.press("=")
  await page.keyboard.press("=")
  const chosen = await editor()
  expect(chosen.fit).toBe(false)
  await page.getByTestId("view-chat").click()
  await page.waitForTimeout(700)
  await page.getByTestId("view-edit").click()
  await page.waitForTimeout(700)
  expect(await editor()).toEqual(chosen)

  await page.evaluate(() => (window as any).chop.invoke("project:close"))
  await page.getByTestId("launcher").waitFor()
  await page.evaluate((dir) => (window as any).chop.invoke("project:open", dir), chop.projectDir("Scale"))
  await expect.poll(() => chop.arrangement()).toBe("edit")
  await page.getByTestId("timeline").waitFor()
  expect((await editor()).pxPerSecond).toBeCloseTo(chosen.pxPerSecond, 3)
  expect((await editor()).fit).toBe(false)
})

test("keeps settings in tabs, and switches the paper and the koi off and on", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Settings", { editor: false })
  const paper = () => page.evaluate(() => document.documentElement.hasAttribute("data-paper"))
  const open = () => page.evaluate(() => (window as any).__chop.useApp.getState().openDialog("settings"))
  const dialog = page.getByTestId("settings-dialog")

  // Both are on until someone says otherwise.
  await expect(page.getByTestId("koi")).toHaveCount(1)
  expect(await paper()).toBe(true)

  await open()
  await page.getByTestId("settings-tab-appearance").click()
  const size = await dialog.boundingBox()
  await page.getByTestId("setting-koi").click()
  await expect(page.getByTestId("koi")).toHaveCount(0)
  await page.getByTestId("setting-paper").click()
  await expect.poll(paper).toBe(false)

  // The arrow keys go from tab to tab, and the window stays the size it is.
  await page.getByTestId("settings-tab-appearance").focus()
  await page.keyboard.press("ArrowDown")
  await expect(page.getByTestId("settings-tab-claude")).toBeFocused()
  await expect(page.getByTestId("settings-tab-claude")).toHaveAttribute("aria-selected", "true")
  await expect(dialog.getByLabel("Path to claude")).toBeVisible()
  expect(await dialog.boundingBox()).toEqual(size)

  await page.keyboard.press("ArrowUp")
  await page.getByTestId("setting-koi").click()
  await expect(page.getByTestId("koi")).toHaveCount(1)
})
