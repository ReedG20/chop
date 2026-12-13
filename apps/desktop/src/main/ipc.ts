import { existsSync } from "node:fs"
import { join } from "node:path"

import { app, dialog, ipcMain, shell, type IpcMainInvokeEvent } from "electron"

import type { Reply, RequestChannel, Requests } from "@shared/ipc"

import type { AppContext } from "./context"
import { errorMessage } from "./files"
import { MEDIA_EXTENSIONS } from "./project/media"
import type { ChopWindow } from "./window"

type Handler<C extends RequestChannel> = (
  window: ChopWindow,
  ...args: Parameters<Requests[C]>
) => ReturnType<Requests[C]> | Promise<ReturnType<Requests[C]>>

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ""
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl && url.startsWith(devUrl)) return true
  return url.startsWith("file://")
}

function requireProject(window: ChopWindow) {
  if (!window.project || !window.agent) throw new Error("No project is open.")
  return { project: window.project, agent: window.agent }
}

export function registerIpc(context: AppContext): void {
  function handle<C extends RequestChannel>(channel: C, handler: Handler<C>): void {
    ipcMain.handle(channel, async (event, ...args): Promise<Reply<ReturnType<Requests[C]>>> => {
      // The preview runs agent-written pages in a frame; only the app's own
      // page may reach the main process.
      if (!isTrustedSender(event)) return { ok: false, error: "Not allowed." }
      const window = context.windowFor(event.sender.id)
      if (!window) return { ok: false, error: "This window is closing." }
      try {
        const value = await handler(window, ...(args as Parameters<Requests[C]>))
        return { ok: true, value }
      } catch (error) {
        return { ok: false, error: errorMessage(error) }
      }
    })
  }

  handle("app:bootstrap", (window) => ({
    version: app.getVersion(),
    settings: context.store.settings,
    toolchain: context.toolchain(),
    recents: context.store.recents(),
    project: window.projectState(),
    testing: context.testing,
  }))

  handle("app:set-settings", async (_window, patch) => {
    const before = context.store.settings
    const settings = await context.store.setSettings(patch)
    context.settingsChanged()
    if (settings.claudePath !== before.claudePath) void context.refreshToolchain()
    return settings
  })

  handle("app:check-toolchain", () => context.refreshToolchain())

  handle("app:open-external", async (_window, url) => {
    if (/^https?:\/\//i.test(url)) await shell.openExternal(url)
  })

  handle("app:reveal", (_window, path) => {
    if (existsSync(path)) shell.showItemInFolder(path)
  })

  handle("app:choose-folder", async (window, title) => {
    const result = await dialog.showOpenDialog(window.window, {
      title,
      properties: ["openDirectory", "createDirectory"],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  handle("project:create", (window, input) => window.createProject(input))

  handle("project:open", async (window, path) => {
    let dir = path
    if (!dir) {
      const result = await dialog.showOpenDialog(window.window, {
        title: "Open a Chop project",
        message: "Choose a project folder",
        defaultPath: context.store.settings.projectsDir,
        properties: ["openDirectory"],
      })
      if (result.canceled || !result.filePaths[0]) return null
      dir = result.filePaths[0]
    }
    if (!existsSync(join(dir, "index.html"))) {
      throw new Error("That folder isn't a Chop project: it has no index.html.")
    }
    return window.openProject(dir)
  })

  handle("project:close", (window) => window.closeProject())

  handle("project:forget", async (_window, path) => {
    await context.store.forgetRecent(path)
    context.recentsChanged()
    return context.store.recents()
  })

  handle("project:apply", (window, input) => requireProject(window).project.apply(input.ops, input.label))
  handle("project:undo", (window) => requireProject(window).project.undo())
  handle("project:redo", (window) => requireProject(window).project.redo())

  handle("project:import", async (window, paths) => {
    const { project } = requireProject(window)
    let files = paths
    if (!files) {
      const result = await dialog.showOpenDialog(window.window, {
        title: "Import media",
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "Media", extensions: MEDIA_EXTENSIONS }],
      })
      if (result.canceled) return { assets: [], skipped: [] }
      files = result.filePaths
    }
    return project.importMedia(files)
  })

  handle("project:add-clip", (window, request) => requireProject(window).project.addClip(request))
  handle("project:waveform", (window, path) => requireProject(window).project.waveform(path))
  handle("project:filmstrip", (window, path) => requireProject(window).project.filmstrip(path))
  handle("project:audio", (window, path) => requireProject(window).project.audio(path))

  handle("render:choose-output", async (window) => {
    const { project } = requireProject(window)
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", ".")
    const result = await dialog.showSaveDialog(window.window, {
      title: "Export video",
      defaultPath: join(project.dir, "renders", `${project.name} ${stamp}.mp4`),
      filters: [{ name: "MP4 video", extensions: ["mp4"] }],
    })
    return result.canceled ? null : (result.filePath ?? null)
  })

  handle("render:start", (window, request) => window.startRender(request))
  handle("render:cancel", (window) => window.render.cancel())

  handle("agent:threads", (window) => requireProject(window).agent.list())
  handle("agent:open", (window, id) => requireProject(window).agent.open(id))
  handle("agent:delete", (window, id) => requireProject(window).agent.remove(id))
  handle("agent:attach", (window, input) => requireProject(window).agent.attach(input))
  handle("agent:detach", (window, path) => requireProject(window).agent.detach(path))
  handle("agent:send", (window, input) =>
    requireProject(window).agent.send(input.threadId, input.text, input.context, input.attachments)
  )
  handle("agent:stop", (window, threadId) => requireProject(window).agent.stop(threadId))
  handle("agent:respond", (window, input) =>
    requireProject(window).agent.respond(input.threadId, input.requestId, input.response)
  )

  handle("editor:context", (window, editorContext) => {
    window.agent?.setContext(editorContext)
  })
}
