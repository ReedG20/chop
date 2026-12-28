import { expect } from "@playwright/test"
import { release } from "node:os"

export const glassSupported =
  process.platform === "darwin" && Number.parseInt(release()) >= 25

// Playwright only knows about the web view. On macOS exercise the AppKit
// field editor and its clear button, including the round trip back to React.
export function searchControl(app, page) {
  const field = page.locator(".search-field:visible")
  const input = field.getByRole("searchbox")
  const call = (action) =>
    app.evaluate((_, action) => globalThis.testSearch(action), action)
  async function ready(label) {
    await expect(field).toBeVisible()
    if (glassSupported) {
      await expect(page.locator("html")).toHaveAttribute("data-glass", "field")
      await expect(field).toHaveAttribute("data-native-search", "true")
      if (label) await check("label:" + label)
    } else if (label) await expect(input).toHaveAccessibleName(label)
  }
  const check = (action) =>
    expect
      .poll(() => call(action), { message: "Native search " + action })
      .toBe(true)
  return {
    async press(key) {
      await ready()
      if (glassSupported) expect(await call(key)).toBe(true)
      else
        await input.press(
          {
            tab: "Tab",
            palette: "ControlOrMeta+k",
            type: "x",
            escape: "Escape",
          }[key]
        )
    },
    async placeholder(text) {
      await ready()
      if (glassSupported) return check("placeholder:" + text)
      await expect(input).toHaveAttribute("placeholder", text)
    },
    async focused() {
      await ready()
      if (glassSupported) return check("focused")
      await expect(input).toBeFocused()
    },
    async fill(text, label) {
      await ready(label)
      if (glassSupported) expect(await call("fill:" + text)).toBe(true)
      else await input.fill(text)
    },
    async clear() {
      await ready()
      if (glassSupported) expect(await call("clear")).toBe(true)
      else await field.getByRole("button", { name: "Clear query" }).click()
    },
    async value(text, label) {
      await ready(label)
      if (glassSupported) return check("value:" + text)
      await expect(input).toHaveValue(text)
    },
  }
}

// A translucent tint would preserve the sharp edges of these stripes.
// Sample the same stripes inside and outside the glass in the real composite.
export async function checkBlur(app, results, field) {
  if (!glassSupported) return
  const rect = await field.boundingBox()
  const pattern = await results.evaluateHandle((el) => {
    const pattern = document.createElement("div")
    pattern.style.cssText =
      "height:200px;flex:none;background:linear-gradient(90deg,#f00 0 30%,transparent 30%),repeating-linear-gradient(90deg,#000 0 6px,#fff 6px 12px)"
    el.prepend(pattern)
    el.scrollTop = 80
    return pattern
  })
  try {
    await expect
      .poll(() =>
        app.evaluate(async ({ BrowserWindow, nativeImage }, rect) => {
          const win = BrowserWindow.getAllWindows().find(
            (w) => !w.webContents.isOffscreen()
          )
          const image = nativeImage.createFromBuffer(
            await globalThis.captureTestWindow()
          )
          if (image.isEmpty()) return {}
          const raw = image.toBitmap()
          const width = image.getSize().width
          const scale = width / win.getContentSize()[0]
          const contrast = (offset) => {
            const y = Math.floor((rect.y + rect.height + offset) * scale)
            const values = []
            const right = rect.x + rect.width
            for (let x = right - 240; x < right - 80; x++) {
              values.push(raw[(y * width + Math.floor(x * scale)) * 4 + 1])
            }
            return Math.max(...values) - Math.min(...values)
          }
          // The red patch must tint the left side of the field. An opaque
          // background would also obscure the stripes, but lose that color.
          const x = Math.floor((rect.x + 90) * scale)
          const y = Math.floor((rect.y + rect.height - 7) * scale)
          const i = (y * width + x) * 4
          return {
            blurred: contrast(-7) < 30,
            sharp: contrast(36) > 175,
            red: raw[i + 2] - raw[i + 1] > 15,
          }
        }, rect)
      )
      .toEqual({ blurred: true, sharp: true, red: true })
  } finally {
    await pattern.evaluate((el) => el.remove())
    await pattern.dispose()
  }
}
