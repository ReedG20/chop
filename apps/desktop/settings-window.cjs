// Settings outside macOS, where native/Settings.swift draws the same pages.
// The workspace owns every preference. This window shows its latest state and
// sends changes back as [key, value].
const { app, BrowserWindow, nativeTheme, screen, shell } = require("electron")
const { join } = require("node:path")

const source = "https://github.com/ReedG20/chop"
const keys = new Set([
  "theme",
  "shareExports",
  "provider",
  "model",
  "effort",
  "permissions",
  "reveal",
  "choose",
  "tools",
  ...[
    "refresh",
    "days",
    "open",
    "keep",
    "release",
    "cancel",
    "forget",
    "download",
    "clear",
  ].map((action) => "storage." + action),
])
const background = () =>
  nativeTheme.shouldUseDarkColors ? "#131313" : "#f3f3f3"

// Windows counts its invisible resize border as part of the window.
const border = process.platform === "win32" ? 8 : 0
function contains(area, frame) {
  return (
    frame.x >= area.x - border &&
    frame.y >= area.y - border &&
    frame.x + frame.width <= area.x + area.width + border &&
    frame.y + frame.height <= area.y + area.height + border
  )
}

function createSettings({ testing = false, send }) {
  let panel

  function open(owner, state) {
    const window = new BrowserWindow({
      parent: owner,
      show: false,
      title: "Settings",
      width: 778,
      height: 600,
      minWidth: 680,
      minHeight: 520,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      backgroundColor: background(),
      webPreferences: {
        preload: join(__dirname, "settings-preload.cjs"),
        backgroundThrottling: !testing,
        spellcheck: false,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    window.removeMenu()
    const current = { window, owner, state, revision: 0, ready: false }
    current.loaded = new Promise((resolve) => (current.finish = resolve))
    current.closed = new Promise((resolve) => window.once("closed", resolve))
    panel = current

    const { webContents } = window
    webContents.setWindowOpenHandler(() => ({ action: "deny" }))
    webContents.on("will-navigate", (event) => {
      if (event.url !== webContents.getURL()) event.preventDefault()
    })
    // These listeners belong to this page and go away with it.
    const listen = (name, handle) =>
      webContents.ipc.on("settings:" + name, (event, ...args) => {
        if (event.senderFrame === webContents.mainFrame) handle(...args)
      })
    webContents.ipc.handle("settings:state", (event) =>
      event.senderFrame === webContents.mainFrame ? payload(current) : null
    )
    listen("ready", () => {
      if (current.ready) return
      current.ready = true
      current.finish()
      if (!testing) {
        window.show()
        window.focus()
      }
    })
    listen("send", (key, value) => {
      if (typeof key !== "string" || typeof value !== "string") return
      const shortcut =
        key.startsWith("shortcut.") && key.slice("shortcut.".length)
      if (
        keys.has(key) ||
        shortcut === "all" ||
        current.state.shortcuts.some((item) => item.id === shortcut)
      )
        send(key, value)
    })
    listen("source", () => {
      if (!testing) void shell.openExternal(source)
    })
    listen("close", () => window.close())

    const recolor = () => window.setBackgroundColor(background())
    nativeTheme.on("updated", recolor)
    // Give focus back before this window goes. Windows can otherwise activate
    // a different app when a child window closes.
    window.on("close", () => {
      if (!testing && window.isFocused() && !owner.isDestroyed()) owner.focus()
    })
    window.once("closed", () => {
      nativeTheme.removeListener("updated", recolor)
      if (panel === current) panel = undefined
    })
    const abandon = () => {
      if (!window.isDestroyed()) window.destroy()
    }
    webContents.once("render-process-gone", abandon)

    // Follow the workspace, which can come from the development server.
    const address = owner.webContents.getURL()
    const loading =
      !app.isPackaged && /^http:\/\/127\.0\.0\.1:\d+\//.test(address)
        ? window.loadURL(new URL("/settings.html", address).href)
        : window.loadFile(join(__dirname, "dist/settings.html"))
    loading.catch((error) => {
      if (window.isDestroyed()) return
      console.error("Couldn’t open Settings.", error)
      abandon()
    })
  }

  const payload = ({ state, revision }) => ({
    ...state,
    version: state.version ?? app.getVersion(),
    revision,
  })

  // Bring Settings to the workspace's display and keep all of it in view.
  function place({ window, owner }) {
    const area = screen.getDisplayMatching(owner.getBounds()).workArea
    const frame = window.getBounds()
    if (window.isVisible() && contains(area, frame)) return
    window.setMinimumSize(Math.min(680, area.width), Math.min(520, area.height))
    const width = Math.min(frame.width, area.width)
    const height = Math.min(frame.height, area.height)
    const from = owner.getBounds()
    const fit = (value, start, room) =>
      Math.round(Math.min(Math.max(value, start), start + room))
    window.setBounds({
      x: fit(from.x + (from.width - width) / 2, area.x, area.width - width),
      y: fit(from.y + (from.height - height) / 2, area.y, area.height - height),
      width,
      height,
    })
  }

  function run(action, state, owner) {
    if (action === "close") return panel?.window.close()
    if (panel && state) {
      panel.state = state
      panel.revision++
      panel.window.webContents.send("settings:state", payload(panel))
    }
    if (action !== "show" || !state || !owner || owner.isDestroyed()) return
    if (!panel) open(owner, state)
    place(panel)
    if (testing || !panel.ready) return
    panel.window.show()
    panel.window.focus()
  }

  // Drive the page with real clicks and keys, without ever showing it.
  async function test([action, ...args] = []) {
    const current = panel
    if (!testing || !current) return null
    const report = current.loaded.then(() => drive(current, action, args))
    return Promise.race([
      current.closed.then(() => null),
      // Closing interrupts the script first. Say so once the window is gone.
      report.catch(async (error) => {
        await new Promise((done) => setTimeout(done, 100))
        if (current.window.isDestroyed()) return null
        throw error
      }),
    ])
  }
  async function drive(current, action, args) {
    const { window } = current
    const { webContents } = window
    const page = (code) => webContents.executeJavaScript(code)
    // Input and scripts reach the page separately. Wait for it to handle one.
    async function input(type, ...events) {
      await page(
        `void (window.handled = new Promise((done) => addEventListener(${JSON.stringify(type)}, () => setTimeout(done), { capture: true, once: true })))`
      )
      for (const event of events) webContents.sendInputEvent(event)
      await page("window.handled")
    }
    const press = (keyCode, modifiers = []) =>
      input(
        "keyup",
        { type: "keyDown", keyCode, modifiers },
        { type: "keyUp", keyCode, modifiers }
      )
    async function click(selector) {
      const point = await page(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)})
        if (!el || el.disabled) return null
        el.scrollIntoView({ block: "center", behavior: "instant" })
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) }
      })()`)
      if (!point) throw Error("Settings has nothing to click at " + selector)
      const button = { ...point, button: "left", clickCount: 1 }
      await input(
        "click",
        { type: "mouseMove", ...point },
        { type: "mouseDown", ...button },
        { type: "mouseUp", ...button }
      )
    }
    const visit = (name) => click(`[data-page=${JSON.stringify(name)}]`)
    const settled = async () => {
      while ((await page("document.body.dataset.revision")) < current.revision)
        await new Promise((done) => setTimeout(done, 10))
    }
    await settled()
    switch (action) {
      case "select":
      case "visit":
        await visit(args[0])
        break
      case "record":
      case "reset": {
        const id = args[0] ?? "all"
        if ((await page("document.body.dataset.page")) !== "Shortcuts")
          await visit("Shortcuts")
        await click(`[data-${action}=${JSON.stringify(id)}]`)
        break
      }
      case "shortcut": {
        const names = {
          Return: "Enter",
          "←": "Left",
          "→": "Right",
          "↑": "Up",
          "↓": "Down",
        }
        const key = args.at(-1)
        await press(
          names[key] ?? (key.length === 1 ? key.toLowerCase() : key),
          args.length === 2 ? [] : ["control"]
        )
        break
      }
      case "displace": {
        const left = Math.min(
          ...screen.getAllDisplays().map(({ bounds }) => bounds.x)
        )
        window.setPosition(left - window.getBounds().width - 1, 0)
        break
      }
      case "close":
        // The first Escape only cancels recording. Closing ends this test.
        for (;;) await press("Escape")
      case "set":
        await page(
          `window.settings.send(${JSON.stringify(args[0])}, ${JSON.stringify(args[1])})`
        )
        break
      case "capture": {
        if (!process.env.CHOP_SHOTS) break
        // A hidden window draws only while it is captured, so the first frames
        // are old. Wait until two in a row match.
        let image, last
        do {
          last = image
          await new Promise((done) => setTimeout(done, 80))
          const frame = await webContents.capturePage(undefined, {
            stayHidden: true,
          })
          image = frame.toPNG()
        } while (!last?.equals(image))
        const name = await page("document.body.dataset.page")
        await require("node:fs/promises").writeFile(
          join(
            process.env.CHOP_SHOTS,
            `settings-${name}-${current.state.theme}.png`
          ),
          image
        )
      }
    }
    await settled()
    const seen = await page(`(() => {
      const tabs = [...document.querySelectorAll("[data-page]:is(button)")]
      return {
        page: document.querySelector("h1").textContent,
        recording: document.querySelector("[data-recording]")?.dataset.record ?? "",
        warning: document.querySelector("[data-warning]")?.textContent ?? "",
        rows: tabs.length,
        selected: tabs.findIndex((el) => el.ariaSelected === "true"),
        toolbar: !!document.querySelector("[role=toolbar]"),
      }
    })()`)
    const frame = window.getBounds()
    return {
      ...seen,
      visible: window.isVisible(),
      onScreen: screen
        .getAllDisplays()
        .some(({ workArea }) => contains(workArea, frame)),
      state: current.state,
    }
  }
  return { run, test }
}

module.exports = { createSettings }
