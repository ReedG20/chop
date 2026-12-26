const { app, BrowserWindow, Menu, nativeTheme, ipcMain } = require("electron")
const { join } = require("node:path")
app.setName("Chop")
// Chop has no asar archive of its own. Treat one inside a folder someone
// attaches as the plain file it is, or copying that folder fails.
process.noAsar = true
const mac = process.platform === "darwin"
const testing = process.argv.includes("--chop-test")
if (testing && mac) app.setActivationPolicy("prohibited")

// Different builds can share one Chromium profile. Only its owner can
// restore drafts and settings, even when the library itself is readable.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  return
}

ipcMain.on("chop:appearance", (event, theme) => {
  if (event.senderFrame !== event.sender.mainFrame) return
  if (["dark", "light", "system"].includes(theme))
    nativeTheme.themeSource = theme
})
let owner,
  state,
  pendingSettings = false
app.on("second-instance", () => {
  if (testing || !owner || owner.isDestroyed()) return
  if (mac && app.isHidden()) app.show()
  if (owner.isMinimized()) owner.restore()
  owner.show()
  owner.focus()
})
ipcMain.on("chop:restart", (event) => {
  if (event.senderFrame !== owner?.webContents.mainFrame || state) return
  app.relaunch()
  app.quit()
})
function glass(request) {
  if (!mac || !owner || owner.isDestroyed()) return false
  return require("./dist/controls.node").glass(
    owner.getNativeWindowHandle(),
    request
  )
}
let searchId
if (testing) {
  globalThis.testGlass = () => glass("inspect")
  globalThis.testSearch = (action) => glass("test:" + action)
  globalThis.captureTestWindow = () =>
    new Promise((resolve) => {
      require("./dist/controls.node").capture(
        owner.getNativeWindowHandle(),
        "",
        (png) => {
          resolve(Buffer.from(png, "base64"))
        }
      )
    })
  globalThis.captureGlass = async (name) => {
    if (!globalThis.testGlass()) return false
    const frame = await globalThis.captureTestWindow()
    if (!frame.length || !process.env.CHOP_SHOTS || name.includes("/"))
      return false
    await require("node:fs/promises").writeFile(
      join(process.env.CHOP_SHOTS, name + ".png"),
      frame
    )
    return true
  }
}
ipcMain.handle("chop:glass", (event, rect) => {
  if (!mac || event.senderFrame !== owner?.webContents.mainFrame) return
  if (!rect) {
    searchId = undefined
    return glass("hide")
  }
  const scale = event.sender.getZoomFactor()
  const placement = { dark: rect.dark === true }
  for (const k of ["x", "y", "width", "height", "radius"]) {
    if (!Number.isFinite(rect[k])) return
    placement[k] = rect[k] * scale
  }
  if (rect.search) placement.search = { ...rect.search, scale }
  const shown = glass(JSON.stringify(placement))
  const id = shown ? rect.search?.id : undefined
  if (id && id !== searchId) {
    const sender = event.sender
    require("./dist/controls.node").search(
      owner.getNativeWindowHandle(),
      id,
      (json) => {
        if (!sender.isDestroyed() && id === searchId)
          sender.send("chop:search", id, JSON.parse(json))
      }
    )
  }
  searchId = id
  return shown
})
ipcMain.on("chop:search", (event, change) => {
  if (
    event.senderFrame !== owner?.webContents.mainFrame ||
    change.id !== searchId
  )
    return
  glass("update:" + JSON.stringify(change))
})
function settings(action, test = []) {
  if (!mac || !owner || owner.isDestroyed() || !state) return
  const sender = owner.webContents
  return new Promise((resolve) => {
    require("./dist/controls.node").settings(
      owner.getNativeWindowHandle(),
      JSON.stringify({ action, state, testing, test }),
      (json) => {
        const [key, value] = JSON.parse(json)
        if (key === "report" && testing) resolve(JSON.parse(value))
        else if (!sender.isDestroyed())
          sender.send("chop:preferences", key, value)
      }
    )
    if (action !== "test") resolve()
  })
}
if (testing) globalThis.testSettings = (...args) => settings("test", args)
function openSettings() {
  if (!state) pendingSettings = true
  else void settings("show")
}
ipcMain.on("chop:settings", (event) => {
  if (event.senderFrame === owner?.webContents.mainFrame) openSettings()
})
ipcMain.on("chop:preferences", (event, key, value) => {
  if (event.senderFrame !== owner?.webContents.mainFrame || key !== "state")
    return
  state = JSON.parse(value)
  const guide = Menu.getApplicationMenu()?.getMenuItemById("welcome")
  if (guide) guide.enabled = state.canShowGuide
  void settings(pendingSettings ? "show" : "update")
  pendingSettings = false
})
ipcMain.handle("chop:mediaDetails", async (event, options) => {
  if (!mac || event.senderFrame !== owner?.webContents.mainFrame) return null
  const controls = require("./dist/controls.node")
  const zoom = event.sender.getZoomFactor()
  for (const k of ["x", "y", "width", "height"]) options[k] *= zoom
  const result = await new Promise((resolve) =>
    controls.edit(
      owner.getNativeWindowHandle(),
      JSON.stringify({ ...options, testing }),
      resolve
    )
  )
  return JSON.parse(result)
})
function openWindow() {
  const window = new BrowserWindow({
    show: false,
    width: 1340,
    height: 860,
    minWidth: 940,
    minHeight: 620,
    titleBarStyle: "hidden",
    trafficLightPosition: { x: 18, y: 19 },
    backgroundColor: mac ? "#00000000" : "#2b2b2b",
    // The renderer dims the tints on blur. Keep the material live behind them.
    ...(mac && { vibrancy: "sidebar", visualEffectState: "active" }),
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      backgroundThrottling: !testing,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  window.webContents.on("will-navigate", (event) => {
    // Try again and switching libraries reload this document.
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })
  if (!testing) window.once("ready-to-show", () => window.show())
  owner = window
  window.webContents.on("did-start-navigation", (event) => {
    // The player loads its own frames without remounting the workspace
    // that publishes preferences and owns the native controls.
    if (!event.isMainFrame || event.isSameDocument) return
    searchId = undefined
    glass("hide")
    void settings("close")
    state = undefined
  })
  window.on("close", () => {
    glass("hide")
    void settings("close")
  })
  window.once("closed", () => {
    owner = undefined
    state = undefined
  })
  const url = process.argv[2]
  if (!app.isPackaged && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(url))
    window.loadURL(url)
  else window.loadFile("dist/index.html")
  return window
}
const { register } = require("./library.cjs")
app.whenReady().then(() => {
  if (
    mac &&
    !testing &&
    app.isPackaged &&
    !app.isInApplicationsFolder() &&
    (/^\/Volumes\/Chop(?: \d+)?\//.test(process.execPath) ||
      process.execPath.includes("/AppTranslocation/")) &&
    require("./updates.cjs").offerInstall(require("electron"))
  )
    return
  require("./media-tools.cjs").configureMedia(app, testing)
  register(testing, () => state?.shareExports === true)
  if (mac)
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: "Chop",
          submenu: [
            { role: "about" },
            require("./updates.cjs").updates(
              require("electron"),
              !testing &&
                app.isPackaged &&
                require("./package.json").signedRelease &&
                app.isInApplicationsFolder()
            ),
            { type: "separator" },
            {
              label: "Settings…",
              accelerator: "Cmd+,",
              click: openSettings,
            },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" },
          ],
        },
        { role: "fileMenu" },
        { role: "editMenu" },
        { role: "viewMenu" },
        { role: "windowMenu" },
        {
          role: "help",
          submenu: [
            {
              id: "welcome",
              label: "Welcome to Chop",
              enabled: false,
              click: () => owner?.webContents.send("chop:preferences", "guide"),
            },
          ],
        },
      ])
    )
  openWindow()
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) openWindow()
    else if (!testing) owner?.show()
  })
})
app.on("window-all-closed", () => app.quit())
