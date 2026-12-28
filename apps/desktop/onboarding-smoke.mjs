import { setTheme } from "./theme-smoke.mjs"
import { _electron as electron, expect } from "@playwright/test"
import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

delete process.env.ELECTRON_RUN_AS_NODE
const profile = mkdtempSync(join(tmpdir(), "chop-guide-"))
const app = await electron.launch({
  cwd: import.meta.dirname,
  executablePath: process.env.CHOP_APP || (await import("electron")).default,
  args: [
    ...(process.env.CHOP_APP ? [] : ["."]),
    "--chop-test",
    "--user-data-dir=" + profile,
  ],
})
const p = await app.firstWindow()
const shot = async (name) => {
  if (!process.env.CHOP_SHOTS) return
  await p.waitForTimeout(500)
  await p.screenshot({
    path: join(process.env.CHOP_SHOTS, name + ".png"),
    scale: "css",
  })
}
const button = (name) => p.getByRole("button", { name, exact: true })
const key = (key) => p.keyboard.press(key)
const entry = p.locator(".entry")
const scene = p.locator(".guide-scene")
const welcome = button("Set up Chop")
const fixture = async (tools, status = "Signed in") =>
  app.evaluate(
    ({ ipcMain }, [tools, status]) => {
      for (const [key, value] of Object.entries({
        tools,
        authStatus: status,
      })) {
        ipcMain.removeHandler("chop:" + key)
        ipcMain.handle("chop:" + key, () => value)
      }
    },
    [tools, status]
  )
try {
  p.setDefaultTimeout(5000)
  p.on("pageerror", console.error)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.focus()
  )
  await expect(welcome).toBeFocused()
  await expect(scene).toBeEmpty()
  await expect(scene).toHaveCSS("background-image", /meadow|dusk/)
  await expect(p.locator(".guide video")).toHaveCount(0)
  await shot("welcome-full")
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(940, 620)
  )
  await fixture({
    Codex: false,
    "Claude Code": false,
    Antigravity: false,
    FFmpeg: false,
    FFprobe: false,
    Chrome: false,
  })
  for (const theme of ["light", "dark"]) {
    await setTheme(app, p, theme)
    await expect(scene).toHaveCSS(
      "background-image",
      theme === "dark" ? /dusk/ : /meadow/
    )
    await expect(scene).toBeInViewport({ ratio: 1 })
    await expect(button("Open sample project")).toBeInViewport({ ratio: 1 })
    await shot("welcome-" + theme)
    await welcome.press("Enter")
    await button("Codex").click()
    await button("Check again").click()
    await expect(p.getByText(/chatgpt.com\/codex\/install/)).toBeVisible()
    await expect(p.locator(".guide")).not.toContainText(
      /brew|FFmpeg|Chrome|Whisper/i
    )
    await expect(p.locator(".guide-command")).toHaveCount(1)
    expect(
      await p
        .locator(".guide-command span")
        .evaluate((el) => el.scrollWidth <= el.clientWidth)
    ).toBe(true)
    await expect(button("Continue for now")).toBeInViewport({ ratio: 1 })
    await expect(scene).toBeEmpty()
    await shot("guide-missing-" + theme)
    await key("Escape")
    await expect(welcome).toBeFocused()
  }
  await welcome.click()
  await p.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async (value) => {
        globalThis.copiedCommand = value
      },
    })
  })
  await fixture({ Codex: true }, "Sign in")
  await button("Check again").click()
  await expect(button("Copy codex login")).toBeVisible()
  await shot("guide-sign-in")
  await button("Terminal").press("Enter")
  await button("Copy codex login").press("Enter")
  await expect(p.getByText("Copied")).toBeVisible()
  expect(await p.evaluate(() => globalThis.copiedCommand)).toBe("codex login")
  await key("Meta+[")
  await expect(welcome).toBeFocused()
  await key("Enter")
  await button("Claude Code").click()
  await expect(p.getByText(/claude.ai\/install/)).toBeVisible()
  await button("Antigravity").click()
  await expect(p.getByText(/antigravity.google\/cli\/install\.sh/)).toBeVisible()
  await shot("guide-agy-missing-dark")
  await setTheme(app, p, "light")
  await shot("guide-agy-missing-light")
  await setTheme(app, p, "dark")
  await p.reload()
  await expect(scene).toBeEmpty()
  await expect(button("Antigravity")).toHaveAttribute("aria-pressed", "true")
  await button("Claude Code").click()
  await expect(button("Claude Code")).toHaveAttribute("aria-pressed", "true")
  const tools = {
    Codex: true,
    "Claude Code": true,
    Antigravity: true,
    FFmpeg: true,
    FFprobe: true,
    Chrome: true,
    Whisper: true,
  }
  await fixture(tools, "Sign in")
  await button("Check again").click()
  await expect(p.getByText("Sign in", { exact: true })).toBeVisible()
  await expect(p.getByText("claude auth login")).toBeVisible()
  await button("Antigravity").click()
  await expect(p.getByText("agy login")).toBeVisible()
  await button("Claude Code").click()
  await fixture(tools)
  await p.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(p.getByText("Signed in")).toBeVisible()
  await expect(p.locator(".guide-command")).toHaveCount(0)
  await shot("guide-ready")
  await button("Start editing").press("Enter")
  await expect(entry).toBeFocused()
  await expect(p.locator(".agent-controls")).toContainText("Claude")
  await p.reload()
  await expect(entry).toBeFocused()
  await expect(p.getByText("Start with a prompt")).toHaveCount(0)
  await expect(button("Try a title card")).toHaveCount(0)
  await expect(entry).toBeEmpty()
  for (const theme of ["dark", "light"]) {
    await setTheme(app, p, theme)
    await expect(p.locator(".bin")).toHaveCount(2)
    await expect(p.locator(".bins")).toBeInViewport({ ratio: 1 })
    await shot("empty-editor-" + theme)
  }
  await p.keyboard.type("My unsent idea")
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById("welcome").click()
  )
  await expect(welcome).toBeFocused()
  await key("Tab")
  await expect(button("Open sample project")).toBeFocused()
  await key("Enter")
  await expect(button("Edit timeline")).toBeVisible()
  const film = p.frameLocator(".composition").frameLocator("iframe")
  await expect(film.locator("#title")).toHaveText("Orbit")
  await key("Meta+k")
  await p.keyboard.type("Set up Chop")
  await key("Enter")
  await expect(button("Back to video")).toBeInViewport()
  await key("Escape")
  await expect(button("Edit timeline")).toBeVisible()
  await key("Meta+[")
  await expect(entry).toHaveText("My unsent idea")
  await p.reload()
  await expect(entry).toHaveText("My unsent idea")
  expect(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((w) => !w.isVisible())
    )
  ).toBe(true)
  console.log(
    "Passed onboarding, tool checks, empty editor, optional sample and draft recovery"
  )
} catch (e) {
  console.error((await p.locator("body").innerText()).slice(0, 800))
  await shot("guide-failure")
  throw e
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
