import { existsSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { app, BrowserWindow, dialog, nativeTheme, shell } from "electron"

import type { Events } from "@shared/ipc"
import type {
  CanvasPreset,
  ProjectState,
  RenderRequest,
  RenderState,
  ThemeSetting,
} from "@shared/types"

import { AgentManager } from "./agent/manager"
import type { AppContext } from "./context"
import { errorMessage } from "./files"
import { RenderJob } from "./project/render"
import { ProjectSession } from "./project/session"
import { createProjectFiles, folderName } from "./project/template"

const here = dirname(fileURLToPath(import.meta.url))

/** Where the agent's skills live: next to the app in dev, in Resources when packaged. */
export function pluginDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "agent-plugin")
    : join(app.getAppPath(), "resources", "agent-plugin")
}

/** The desk colour (`--background`), so a window never flashes white or black while it loads. */
const BACKGROUNDS = { light: "#eceae4", dark: "#0e0e0d" }

export function resolvedTheme(theme: ThemeSetting): "light" | "dark" {
  if (theme === "system") return nativeTheme.shouldUseDarkColors ? "dark" : "light"
  return theme
}

/**
 * One window and the project it has open. Each window owns its project
 * session, its agent threads and its export job, so two projects can be open
 * side by side without knowing about each other.
 */
export class ChopWindow {
  readonly window: BrowserWindow
  project: ProjectSession | null = null
  agent: AgentManager | null = null
  readonly render: RenderJob
  private closing = false

  constructor(private readonly context: AppContext) {
    this.window = new BrowserWindow({
      width: 1480,
      height: 920,
      minWidth: 1040,
      minHeight: 640,
      show: false,
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 18, y: 17 },
      backgroundColor: BACKGROUNDS[resolvedTheme(context.store.settings.theme)],
      webPreferences: {
        preload: join(here, "../preload/index.cjs"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        // A video editor has to be able to play without a click first.
        autoplayPolicy: "no-user-gesture-required",
      },
    })
    this.render = new RenderJob((state) => this.send("render:state", state))

    this.window.once("ready-to-show", () => {
      if (!context.testing || process.env.CHOP_E2E_SHOW === "1") this.window.show()
    })
    // Links never navigate the app; they open in the browser.
    this.window.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) void shell.openExternal(url)
      return { action: "deny" }
    })
    this.window.webContents.on("will-navigate", (event, url) => {
      if (url !== this.window.webContents.getURL()) event.preventDefault()
    })
    this.window.on("close", (event) => {
      if (this.closing) return
      if (this.agent?.busy || this.render.running) {
        const choice = context.testing
          ? 0
          : dialog.showMessageBoxSync(this.window, {
              type: "question",
              buttons: ["Close", "Cancel"],
              defaultId: 1,
              cancelId: 1,
              message: this.render.running ? "An export is still running." : "Chop is still working.",
              detail: "Closing the window stops it. Work already saved to the project is kept.",
            })
        if (choice !== 0) {
          event.preventDefault()
          return
        }
      }
      event.preventDefault()
      this.closing = true
      void this.closeProject(false).finally(() => this.window.destroy())
    })

    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl) void this.window.loadURL(devUrl)
    else void this.window.loadFile(join(here, "../renderer/index.html"))
  }

  send<C extends keyof Events>(channel: C, payload: Events[C]): void {
    if (this.window.isDestroyed() || this.window.webContents.isDestroyed()) return
    this.window.webContents.send(channel, payload)
  }

  projectState(): ProjectState | null {
    return this.project?.state() ?? null
  }

  private setTitle(): void {
    const name = this.project?.name
    this.window.setTitle(name ? `${name} — Chop` : "Chop")
    this.window.setRepresentedFilename(this.project?.dir ?? "")
  }

  async openProject(dir: string): Promise<ProjectState> {
    // Opening the project another window already has would give the file two writers.
    const other = this.context.windows().find((w) => w !== this && w.project?.dir === dir)
    if (other) {
      other.window.focus()
      throw new Error("That project is already open in another window.")
    }
    const session = await ProjectSession.open(dir, this.context.server)
    await this.closeProject(false)
    this.project = session
    this.agent = new AgentManager({
      project: session,
      settings: () => this.context.store.settings,
      claude: () => this.context.toolchain().claude,
      pluginDir: pluginDir(),
      emit: (event) => this.send("agent:event", event),
      command: (command) => this.send("editor:command", command),
    })
    session.on("state", (state) => this.send("project:state", state))
    await this.context.store.touchRecent(dir, session.name)
    this.context.recentsChanged()
    this.setTitle()
    const state = session.state()
    this.send("project:state", state)
    return state
  }

  async createProject(input: { name: string; preset: CanvasPreset; parentDir?: string }): Promise<ProjectState> {
    const name = input.name.trim() || "Untitled"
    const parent = input.parentDir ?? this.context.store.settings.projectsDir
    await mkdir(parent, { recursive: true })
    const base = join(parent, folderName(name))
    let dir = base
    for (let n = 2; existsSync(dir); n++) dir = `${base} ${n}`
    try {
      await createProjectFiles({ dir, name, preset: input.preset })
    } catch (error) {
      throw new Error(`Couldn't create the project: ${errorMessage(error)}`)
    }
    return this.openProject(dir)
  }

  async closeProject(notify = true): Promise<void> {
    this.render.cancel()
    const { agent, project } = this
    this.agent = null
    this.project = null
    await agent?.dispose()
    await project?.close()
    if (notify) {
      this.setTitle()
      this.send("project:state", null)
    }
  }

  async startRender(request: RenderRequest): Promise<void> {
    if (!this.project) return
    await this.render.start(this.project.dir, request)
  }

  renderState(): RenderState {
    return this.render.state
  }
}
