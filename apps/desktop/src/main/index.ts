import { existsSync, statSync } from "node:fs"
import { join } from "node:path"

import { app, BrowserWindow, nativeImage, nativeTheme } from "electron"

import type { Toolchain } from "@shared/types"

import { ensureCliShim } from "./agent/env"
import type { AppContext } from "./context"
import { registerIpc } from "./ipc"
import { buildMenu } from "./menu"
import { PreviewServer } from "./previewServer"
import { hydratePath } from "./shellEnv"
import { AppStore } from "./store"
import { checkToolchain } from "./toolchain"
import { ChopWindow, resolvedTheme } from "./window"

const testing = process.env.CHOP_E2E === "1"

app.setName("Chop")
// Tests and side-by-side dev builds get their own settings and recents.
if (process.env.CHOP_USER_DATA) app.setPath("userData", process.env.CHOP_USER_DATA)

const store = new AppStore()
const server = new PreviewServer()
const windows = new Set<ChopWindow>()
let toolchain: Toolchain = {
  claude: { state: "checking" },
  ffmpeg: { found: false, path: null, version: null },
  ffprobe: { found: false, path: null, version: null },
}
let checking: Promise<Toolchain> | null = null

function isProjectDir(path: string): boolean {
  try {
    return statSync(path).isDirectory() && existsSync(join(path, "index.html"))
  } catch {
    return false
  }
}

const context: AppContext = {
  store,
  server,
  testing,
  toolchain: () => toolchain,
  refreshToolchain() {
    // One check at a time; a second caller gets the result of the first.
    checking ??= checkToolchain(store.settings.claudePath)
      .then((result) => {
        toolchain = result
        for (const window of windows) window.send("app:toolchain", toolchain)
        return result
      })
      .finally(() => {
        checking = null
      })
    return checking
  },
  windows: () => [...windows],
  windowFor: (id) => [...windows].find((w) => !w.window.isDestroyed() && w.window.webContents.id === id),
  openWindow(projectDir) {
    const window = new ChopWindow(context)
    windows.add(window)
    window.window.on("closed", () => {
      windows.delete(window)
      buildMenu(context)
    })
    window.window.on("focus", () => buildMenu(context))
    if (projectDir) {
      window.window.webContents.once("did-finish-load", () => {
        void window.openProject(projectDir).catch(() => {})
      })
    }
    return window
  },
  recentsChanged() {
    const recents = store.recents()
    for (const window of windows) window.send("app:recents", recents)
    buildMenu(context)
  },
  settingsChanged() {
    nativeTheme.themeSource = store.settings.theme
    for (const window of windows) {
      window.send("app:settings", store.settings)
      window.window.setBackgroundColor(resolvedTheme(store.settings.theme) === "dark" ? "#151412" : "#f6f3ec")
    }
  },
}

/** Opens a project folder handed over by Finder, the Dock or a second launch. */
function openFromOutside(path: string): void {
  if (!isProjectDir(path)) return
  const existing = [...windows].find((w) => w.project?.dir === path)
  if (existing) return existing.window.focus()
  const empty = [...windows].find((w) => !w.project)
  if (empty) {
    void empty.openProject(path).catch(() => {})
    empty.window.focus()
  } else {
    context.openWindow(path)
  }
}

if (!testing && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let pendingOpen: string | null = null

  app.on("second-instance", (_event, argv) => {
    const path = argv.find((arg) => isProjectDir(arg))
    if (path) openFromOutside(path)
    else [...windows][0]?.window.focus()
  })

  app.on("open-file", (event, path) => {
    event.preventDefault()
    if (app.isReady()) openFromOutside(path)
    else pendingOpen = path
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" || testing) app.quit()
  })

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) context.openWindow()
  })

  app.on("before-quit", () => server.stop())

  void app.whenReady().then(async () => {
    await Promise.all([hydratePath(), store.load()])
    nativeTheme.themeSource = store.settings.theme
    await Promise.all([server.start(), ensureCliShim()])
    registerIpc(context)
    buildMenu(context)

    if (!app.isPackaged && process.platform === "darwin") {
      const icon = nativeImage.createFromPath(join(app.getAppPath(), "resources", "icons", "icon.png"))
      if (!icon.isEmpty()) app.dock?.setIcon(icon)
    }

    const fromArgs = process.argv.slice(1).find((arg) => !arg.startsWith("-") && isProjectDir(arg))
    context.openWindow(process.env.CHOP_OPEN_PROJECT ?? pendingOpen ?? fromArgs ?? undefined)
    void context.refreshToolchain()

    // The login can change while Chop is open (signing in from a terminal),
    // so look again whenever the user comes back to the app.
    app.on("browser-window-focus", () => {
      if (toolchain.claude.state !== "ready" && toolchain.claude.state !== "checking") {
        void context.refreshToolchain()
      }
    })
  })
}
