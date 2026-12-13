import { app, BrowserWindow, Menu, shell, type MenuItemConstructorOptions } from "electron"

import type { MenuCommand } from "@shared/types"

import type { AppContext } from "./context"

/**
 * The application menu. Most items just name a command and hand it to the
 * focused window, which decides what it means there: Undo, for instance,
 * belongs to a text field when one is focused and to the timeline otherwise.
 * Single-key editing shortcuts (Space, S, Delete) are deliberately not menu
 * accelerators, so they can't steal keystrokes from the chat box.
 */
export function buildMenu(context: AppContext): void {
  const send = (command: MenuCommand) => (): void => {
    const focused = BrowserWindow.getFocusedWindow()
    const target = context.windows().find((w) => w.window === focused) ?? context.windows()[0]
    if (target) target.send("menu:command", command)
    else if (command === "new-project" || command === "open-project") {
      context.openWindow().window.webContents.once("did-finish-load", () => {
        context.windows()[0]?.send("menu:command", command)
      })
    }
  }

  const hasProject = (): boolean => {
    const focused = BrowserWindow.getFocusedWindow()
    return !!context.windows().find((w) => w.window === focused)?.project
  }
  const inProject = hasProject()

  const recents = context.store.recents().filter((recent) => recent.exists).slice(0, 10)
  const recentItems: MenuItemConstructorOptions[] = recents.length
    ? recents.map((recent) => ({
        label: recent.name,
        sublabel: recent.path,
        click: () => {
          const existing = context.windows().find((w) => w.project?.dir === recent.path)
          if (existing) return existing.window.focus()
          const focused = BrowserWindow.getFocusedWindow()
          const current = context.windows().find((w) => w.window === focused)
          if (current && !current.project) {
            void current.openProject(recent.path).catch(() => {})
          } else {
            context.openWindow(recent.path)
          }
        },
      }))
    : [{ label: "No Recent Projects", enabled: false }]

  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Settings…", accelerator: "Cmd+,", click: send("settings") },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "New Project…", accelerator: "Cmd+N", click: send("new-project") },
        { label: "New Window", accelerator: "Cmd+Shift+N", click: () => void context.openWindow() },
        { label: "Open…", accelerator: "Cmd+O", click: send("open-project") },
        { label: "Open Recent", submenu: recentItems },
        { type: "separator" },
        { label: "Import Media…", accelerator: "Cmd+I", enabled: inProject, click: send("import-media") },
        { label: "Export…", accelerator: "Cmd+E", enabled: inProject, click: send("export") },
        { type: "separator" },
        { label: "Close Project", accelerator: "Cmd+Shift+W", enabled: inProject, click: send("close-project") },
        { role: "close" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { label: "Undo", accelerator: "Cmd+Z", click: send("undo") },
        { label: "Redo", accelerator: "Cmd+Shift+Z", click: send("redo") },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { label: "Delete", enabled: inProject, click: send("delete") },
        { type: "separator" },
        { label: "Select All", accelerator: "Cmd+A", click: send("select-all") },
        { label: "Deselect All", accelerator: "Cmd+Shift+A", enabled: inProject, click: send("deselect") },
        { type: "separator" },
        { label: "Split at Playhead", accelerator: "Cmd+B", enabled: inProject, click: send("split") },
        { label: "Duplicate", accelerator: "Cmd+D", enabled: inProject, click: send("duplicate") },
        { type: "separator" },
        { label: "Bring to Front", accelerator: "Cmd+Shift+]", enabled: inProject, click: send("bring-to-front") },
        { label: "Send to Back", accelerator: "Cmd+Shift+[", enabled: inProject, click: send("send-to-back") },
        { type: "separator" },
        { label: "Snapping", accelerator: "Cmd+Shift+S", enabled: inProject, click: send("toggle-snapping") },
      ],
    },
    {
      label: "View",
      submenu: [
        // The same three views, in the same order, as the switch in the title bar.
        { label: "Chat", accelerator: "Cmd+1", enabled: inProject, click: send("view-chat") },
        { label: "Watch", accelerator: "Cmd+2", enabled: inProject, click: send("view-watch") },
        { label: "Edit", accelerator: "Cmd+3", enabled: inProject, click: send("view-edit") },
        { type: "separator" },
        { label: "Zoom In", accelerator: "Cmd+=", enabled: inProject, click: send("zoom-in") },
        { label: "Zoom Out", accelerator: "Cmd+-", enabled: inProject, click: send("zoom-out") },
        { label: "Zoom to Fit", accelerator: "Cmd+0", enabled: inProject, click: send("zoom-fit") },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged
          ? []
          : ([{ type: "separator" }, { role: "reload" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[])),
      ],
    },
    {
      label: "Chat",
      submenu: [
        { label: "New Chat", accelerator: "Cmd+Shift+O", enabled: inProject, click: send("new-chat") },
        { label: "Focus Message Box", accelerator: "Cmd+L", enabled: inProject, click: send("focus-chat") },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        {
          label: "HyperFrames Documentation",
          click: () => void shell.openExternal("https://hyperframes.heygen.com"),
        },
        {
          label: "Claude Code Documentation",
          click: () => void shell.openExternal("https://code.claude.com/docs"),
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
