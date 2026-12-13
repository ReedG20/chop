import { execFileSync } from "node:child_process"
import { join } from "node:path"

import { expect, test } from "./app"
import { MEDIA } from "./media"

test("exports the timeline to an MP4", async ({ chop }) => {
  test.setTimeout(240_000)
  const { page } = chop
  await chop.newProject("Export")
  await chop.importMedia([MEDIA.lanterns, MEDIA.drums])
  await chop.addToTimeline("lanterns.mp4")
  await chop.addToTimeline("drums.m4a")
  // Keep the render short: trim the audio to the picture.
  await chop.clipLocator("drums").click()
  await page.getByTestId("field-length").fill("4")
  await page.getByTestId("field-length").press("Enter")
  await expect.poll(async () => (await chop.snapshot()).duration).toBe(4)

  const output = join(chop.projects, "exports", "export.mp4")
  // Stand in for the native save panel.
  await chop.app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, output)

  await page.getByTestId("export").click()
  await expect(page.getByTestId("export-dialog")).toBeVisible()
  await page.getByRole("radio", { name: "Draft" }).click()
  await page.getByTestId("export-start").click()
  await expect(page.getByTestId("export-progress")).toBeVisible()
  await expect(page.getByTestId("export-done")).toBeVisible({ timeout: 200_000 })

  const probe = execFileSync("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration:stream=codec_type,width,height",
    "-of", "json",
    output,
  ]).toString()
  const info = JSON.parse(probe) as { format: { duration: string }; streams: { codec_type: string; width?: number; height?: number }[] }
  expect(Number(info.format.duration)).toBeCloseTo(4, 0)
  const video = info.streams.find((stream) => stream.codec_type === "video")
  expect([video?.width, video?.height]).toEqual([1920, 1080])
  expect(info.streams.some((stream) => stream.codec_type === "audio")).toBe(true)
})

test("an export can be cancelled", async ({ chop }) => {
  test.setTimeout(120_000)
  const { page } = chop
  await chop.newProject("Cancel")
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")
  const output = join(chop.projects, "exports", "cancelled.mp4")
  await chop.app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, output)

  await page.getByTestId("export").click()
  await page.getByTestId("export-start").click()
  await expect(page.getByTestId("export-progress")).toBeVisible()
  await page.getByRole("button", { name: "Cancel export" }).click()
  await expect
    .poll(async () => page.evaluate(() => (window as any).__chop.useApp.getState().render.status), { timeout: 20_000 })
    .toBe("cancelled")
})
