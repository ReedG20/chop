import { useApp } from "@/store/app"
import { editorContext, useChat } from "@/store/chat"
import { compositionDuration, useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { api, errorText } from "./api"
import { handleKeyDown, runMenuCommand } from "./commands"
import { playback } from "./playback"
import { transport } from "./transport"

let started = false

/** Loads the app's state and wires every event from the main process into the stores. */
export async function boot(): Promise<void> {
  if (started) return
  started = true

  // Playback plays what is on the timeline, so it hears about every change to it.
  useApp.subscribe((state, previous) => {
    if (state.project === previous.project) return
    const composition = state.project?.composition
    playback.setTimeline(composition?.clips ?? [], state.project?.baseUrl ?? "", composition?.duration ?? 0)
  })

  api.on("project:state", (project) => {
    const before = useApp.getState().project
    // Before the window is drawn for it: a project opens the way it was left.
    if (before?.path !== project?.path) useView.getState().load(project?.path ?? null)
    useApp.setState({ project })
    if (!project || before?.path !== project.path) {
      useEditor.getState().reset()
      useChat.getState().reset()
      useApp.setState({ render: { status: "idle" } })
      if (project) void useChat.getState().load()
      return
    }
    // Anything that no longer exists drops out of the selection, and the
    // playhead can't sit past a shortened composition.
    const editor = useEditor.getState()
    const keys = new Set(project.composition.clips.map((clip) => clip.key))
    const selection = editor.selection.filter((key) => keys.has(key))
    if (selection.length !== editor.selection.length) editor.select(selection)
    if (editor.playhead > project.composition.duration) {
      useEditor.setState({ playhead: project.composition.duration })
    }
  })
  api.on("app:toolchain", (toolchain) => useApp.setState({ toolchain }))
  api.on("app:settings", (settings) => useApp.setState({ settings }))
  api.on("app:recents", (recents) => useApp.setState({ recents }))
  api.on("render:state", (render) => useApp.setState({ render }))
  api.on("agent:event", (event) => useChat.getState().apply(event))
  api.on("menu:command", runMenuCommand)
  api.on("editor:command", (command) => {
    const editor = useEditor.getState()
    if (command.type === "seek") editor.seek(Math.min(command.time, compositionDuration()))
    else editor.select(command.ids)
  })

  window.addEventListener("keydown", handleKeyDown)
  // A file dropped anywhere but a drop target must not navigate the window away.
  window.addEventListener("dragover", (event) => event.preventDefault())
  window.addEventListener("drop", (event) => event.preventDefault())

  // Keep the main process up to date on what the user is looking at, so the
  // agent's tools answer with the present, not with the last message sent.
  let pending = 0
  useEditor.subscribe((state, previous) => {
    if (
      state.playhead === previous.playhead &&
      state.selection === previous.selection &&
      state.playing === previous.playing
    ) {
      return
    }
    window.clearTimeout(pending)
    pending = window.setTimeout(
      () => {
        if (useApp.getState().project) void api.invoke("editor:context", editorContext()).catch(() => {})
      },
      state.playing ? 500 : 120
    )
  })

  const media = window.matchMedia("(prefers-color-scheme: dark)")
  const applyTheme = (): void => {
    document.documentElement.classList.toggle("dark", media.matches)
  }
  media.addEventListener("change", applyTheme)
  applyTheme()

  try {
    const bootstrap = await api.invoke("app:bootstrap")
    useView.getState().load(bootstrap.project?.path ?? null)
    useApp.setState({
      ready: true,
      version: bootstrap.version,
      testing: bootstrap.testing,
      settings: bootstrap.settings,
      toolchain: bootstrap.toolchain,
      recents: bootstrap.recents,
      project: bootstrap.project,
    })
    if (bootstrap.project) void useChat.getState().load()
  } catch (error) {
    useApp.setState({ fatal: errorText(error) })
  }

  // Lets end-to-end tests read state without reaching into React.
  if (useApp.getState().testing) {
    Object.assign(window, { __chop: { useApp, useEditor, useChat, useView, transport, playback } })
  }
}
