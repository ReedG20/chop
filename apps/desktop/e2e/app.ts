import { _electron as electron, expect, test as base, type ElectronApplication, type Page } from "@playwright/test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const DESKTOP = dirname(dirname(fileURLToPath(import.meta.url)))

export interface ClipInfo {
  id: string
  key: string
  kind: string
  start: number
  duration: number
  track: number
  mediaStart: number
  zIndex: number | null
}

export interface Snapshot {
  clips: ClipInfo[]
  duration: number
  undo: string | null
  redo: string | null
  issues: number
  media: string[]
  playhead: number
  playing: boolean
  selection: string[]
  pxPerSecond: number
}

/** A running copy of Chop with its own profile and projects folder. */
export class Chop {
  app!: ElectronApplication
  page!: Page
  readonly userData = mkdtempSync(join(tmpdir(), "chop-e2e-profile-"))
  readonly projects = mkdtempSync(join(tmpdir(), "chop-e2e-projects-"))
  /** Lines the main process wrote to stderr, for failure output. */
  readonly stderr: string[] = []

  async launch(): Promise<void> {
    // CHOP_E2E_APP points the same tests at a packaged build, e.g.
    // dist/mac-arm64/Chop.app/Contents/MacOS/Chop
    const packaged = process.env.CHOP_E2E_APP
    this.app = await electron.launch({
      // Chromium's own switch: the audio pipeline runs as usual, nothing reaches the speakers.
      ...(packaged ? { executablePath: packaged, args: ["--mute-audio"] } : { args: [".", "--mute-audio"] }),
      cwd: DESKTOP,
      // Playwright pins pages to a light colour scheme unless told otherwise,
      // which would hide Chop's own appearance setting.
      colorScheme: null,
      env: {
        ...(process.env as Record<string, string>),
        CHOP_E2E: "1",
        CHOP_USER_DATA: this.userData,
        CHOP_PROJECTS_DIR: this.projects,
      },
    })
    this.app.process().stderr?.on("data", (chunk) => this.stderr.push(String(chunk)))
    this.page = await this.app.firstWindow()
    await this.page.waitForLoadState("domcontentloaded")
    await this.page.getByTestId("launcher").or(this.page.getByTestId("editor")).waitFor({ timeout: 30_000 })
  }

  /** Quits and starts again with the same profile, as a person reopening the app would. */
  async relaunch(): Promise<void> {
    await this.app.close()
    await this.launch()
  }

  async close(): Promise<void> {
    await this.app?.close().catch(() => {})
    rmSync(this.userData, { recursive: true, force: true })
    rmSync(this.projects, { recursive: true, force: true })
  }

  projectDir(name: string): string {
    return join(this.projects, name)
  }

  /**
   * Makes a project. It opens as a conversation; most tests are about the
   * editor, so unless told otherwise this opens that too.
   */
  async newProject(name: string, options: { editor?: boolean } = {}): Promise<void> {
    const { page } = this
    await page.getByTestId("new-project").click()
    await page.getByTestId("project-name").fill(name)
    await page.getByTestId("create-project").click()
    await page.getByTestId("editor").waitFor()
    if (options.editor ?? true) await this.openEditor()
  }

  async openEditor(): Promise<void> {
    const { page } = this
    if ((await this.arrangement()) !== "edit") await page.getByTestId("view-edit").click()
    await page.getByTestId("timeline").waitFor()
  }

  /** Which of its arrangements the window is in: chat, watch, mini or edit. */
  async arrangement(): Promise<string | null> {
    return this.page.getByTestId("editor").getAttribute("data-arrangement")
  }

  /** Imports files the way a drop or the file picker does, minus the native dialog. */
  async importMedia(paths: string[]): Promise<{ assets: unknown[]; skipped: string[] }> {
    const result = await this.page.evaluate(
      (files) => (window as any).chop.invoke("project:import", files),
      paths
    )
    await expect(this.page.getByTestId("media-item")).toHaveCount(
      (await this.snapshot()).media.length
    )
    return result
  }

  /** Puts a media item on the timeline at the playhead, as a double-click does. */
  async addToTimeline(name: string): Promise<void> {
    const before = (await this.snapshot()).clips.length
    await this.page.getByTestId("tab-media").click()
    await this.page.getByTestId("media-item").filter({ hasText: name }).dblclick()
    await expect.poll(async () => (await this.snapshot()).clips.length).toBe(before + 1)
  }

  async snapshot(): Promise<Snapshot> {
    return this.page.evaluate(() => {
      const chop = (window as any).__chop
      const project = chop.useApp.getState().project
      const editor = chop.useEditor.getState()
      return {
        clips: project.composition.clips.map((clip: any) => ({
          id: clip.id,
          key: clip.key,
          kind: clip.kind,
          start: clip.start,
          duration: clip.duration,
          track: clip.track,
          mediaStart: clip.mediaStart,
          zIndex: clip.zIndex,
        })),
        duration: project.composition.duration,
        undo: project.undoLabel,
        redo: project.redoLabel,
        issues: project.composition.issues.length,
        media: project.media.map((asset: any) => asset.name),
        playhead: editor.playhead,
        playing: editor.playing,
        selection: editor.selection,
        pxPerSecond: editor.pxPerSecond,
      }
    })
  }

  async clip(id: string): Promise<ClipInfo> {
    const found = (await this.snapshot()).clips.find((clip) => clip.id === id)
    if (!found) throw new Error(`No clip "${id}" on the timeline`)
    return found
  }

  clipLocator(id: string) {
    return this.page.locator(`[data-testid="clip"][data-clip="${id}"]`)
  }

  /** Drags from a point inside a clip by `dx` pixels. Alt turns snapping off for the drag. */
  async dragClip(id: string, zone: "body" | "start" | "end", dx: number, dy = 0): Promise<void> {
    const { page } = this
    const box = await this.clipLocator(id).boundingBox()
    if (!box) throw new Error(`Clip "${id}" is not on screen`)
    const x = zone === "start" ? box.x + 3 : zone === "end" ? box.x + box.width - 3 : box.x + Math.min(40, box.width / 2)
    const y = box.y + box.height / 2
    await page.keyboard.down("Alt")
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 })
    await page.mouse.move(x + dx, y + dy, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.up("Alt")
  }

  async seek(seconds: number): Promise<void> {
    await this.page.evaluate((time) => (window as any).__chop.useEditor.getState().seek(time), seconds)
  }
}

export const test = base.extend<{ chop: Chop }>({
  chop: async ({}, use, testInfo) => {
    const chop = new Chop()
    await chop.launch()
    await use(chop)
    if (testInfo.status !== testInfo.expectedStatus) {
      await chop.page
        ?.screenshot({ path: testInfo.outputPath("failure.png") })
        .catch(() => {})
      if (chop.stderr.length > 0) await testInfo.attach("main-stderr", { body: chop.stderr.join(""), contentType: "text/plain" })
    }
    await chop.close()
  },
})

export { expect }
