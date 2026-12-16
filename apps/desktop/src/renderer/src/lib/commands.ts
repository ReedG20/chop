import { canSplit, clipsAt, firstFreeTrack, restackOps, type Clip, type EditOp } from "@workspace/composition"

import type { MediaAsset, MenuCommand, ProjectState } from "@shared/types"

import { attempt, useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { composition, fps, selectedClips, useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { api } from "./api"
import { mediaIsUnderMessage } from "./mediaPlace"

/**
 * Every action the editor offers, in one place, so the menu bar, the keyboard
 * and the buttons can't drift apart.
 */

export async function applyOps(ops: EditOp[], label: string): Promise<string[] | null> {
  if (ops.length === 0) return []
  const result = await attempt(api.invoke("project:apply", { ops, label }), "Couldn't make that edit.")
  if (!result) return null
  const failure = result.failures[0]
  if (failure) {
    const more = result.failures.length - 1
    useApp.getState().toast(more > 0 ? `${failure.reason} (and ${more} more)` : failure.reason, { kind: "error" })
  }
  return result.createdIds
}

export function undo(): void {
  if (useApp.getState().project?.canUndo) void attempt(api.invoke("project:undo"), "Couldn't undo.")
}

export function redo(): void {
  if (useApp.getState().project?.canRedo) void attempt(api.invoke("project:redo"), "Couldn't redo.")
}

function editable(clips: Clip[]): Clip[] {
  const skipped = clips.filter((clip) => !clip.editable)
  if (skipped.length > 0) {
    useApp
      .getState()
      .toast(
        skipped.length === 1
          ? `"${skipped[0]!.label}" has no id of its own, so it can only be changed by asking Chop.`
          : `${skipped.length} clips have no id of their own, so they can only be changed by asking Chop.`
      )
  }
  return clips.filter((clip) => clip.editable)
}

export async function deleteSelection(): Promise<void> {
  const clips = editable(selectedClips())
  if (clips.length === 0) return
  const done = await applyOps(
    [{ type: "delete", ids: clips.map((clip) => clip.id) }],
    clips.length === 1 ? "Delete clip" : `Delete ${clips.length} clips`
  )
  if (done) useEditor.getState().select([])
}

/** Splits the selected clips under the playhead, or every clip under it when nothing is selected. */
export async function splitAtPlayhead(): Promise<void> {
  const current = composition()
  if (!current) return
  const { playhead, selection } = useEditor.getState()
  const under = clipsAt(current, playhead)
  const chosen = selection.length > 0 ? under.filter((clip) => selection.includes(clip.key)) : under
  const targets = chosen.filter(canSplit)
  if (targets.length === 0) {
    const blocked = chosen.length > 0 || under.length > 0
    useApp
      .getState()
      .toast(
        blocked
          ? "Only video, audio and image clips can be split here. Ask Chop to split animated elements."
          : "Move the playhead over a clip to split it."
      )
    return
  }
  const created = await applyOps(
    targets.map((clip) => ({ type: "split" as const, id: clip.id, at: playhead })),
    targets.length === 1 ? "Split clip" : `Split ${targets.length} clips`
  )
  if (created && created.length > 0) useEditor.getState().select(created)
}

/** Puts the selected clips in front of, or behind, everything else in the picture. */
export async function restackSelection(to: "front" | "back"): Promise<void> {
  const current = composition()
  if (!current) return
  const clips = editable(selectedClips())
  if (clips.length === 0) return
  if (clips.every((clip) => clip.kind === "audio")) {
    useApp.getState().toast("Sound has no front or back. Pick a clip that shows in the picture.")
    return
  }
  const ops = restackOps(current.clips, clips.map((clip) => clip.id), to)
  await applyOps(ops, to === "front" ? "Bring to front" : "Send to back")
}

export async function duplicateSelection(): Promise<void> {
  const current = composition()
  if (!current) return
  const clips = editable(selectedClips())
  const targets = clips.filter(canSplit)
  if (targets.length === 0) {
    if (clips.length > 0) {
      useApp.getState().toast("Only video, audio and image clips can be duplicated here. Ask Chop to copy animated elements.")
    }
    return
  }
  // Each copy goes straight after its original, on the first track with room.
  const taken = [...current.clips]
  const ops: EditOp[] = targets.map((clip) => {
    const track = firstFreeTrack(taken, clip.end, clip.end + clip.duration, clip.track)
    taken.push({ ...clip, key: `${clip.key}+copy`, start: clip.end, end: clip.end + clip.duration, track })
    return { type: "duplicate", id: clip.id, start: clip.end, track }
  })
  const created = await applyOps(ops, targets.length === 1 ? "Duplicate clip" : `Duplicate ${targets.length} clips`)
  if (created && created.length > 0) useEditor.getState().select(created)
}

export function selectAll(): void {
  useEditor.getState().select((composition()?.clips ?? []).map((clip) => clip.key))
}

export function stepFrames(frames: number): void {
  const editor = useEditor.getState()
  const rate = fps()
  editor.seek(Math.round(editor.playhead * rate + frames) / rate)
}

export async function importMedia(paths?: string[]): Promise<MediaAsset[]> {
  const result = await attempt(api.invoke("project:import", paths), "Couldn't import that.")
  if (!result) return []
  const { toast } = useApp.getState()
  if (result.skipped.length > 0) {
    toast(
      result.skipped.length === 1
        ? `${result.skipped[0]} isn't a video, audio or image file Chop can use.`
        : `${result.skipped.length} files aren't video, audio or images Chop can use.`,
      { kind: "error" }
    )
  }
  if (result.assets.length > 0) {
    // Show where it landed: the editor's media tab, or the project's media in the title bar.
    // Under the message box of a new project it is already in view.
    useEditor.setState({ side: "media" })
    if (!useView.getState().editing && !mediaIsUnderMessage()) useView.getState().setMediaOpen(true)
  }
  return result.assets
}

/** Puts a media file on the timeline and selects the new clip. */
export async function addClip(assetPath: string, start: number, track?: number): Promise<boolean> {
  const result = await attempt(
    api.invoke("project:add-clip", { assetPath, start, track }),
    "Couldn't add that to the timeline."
  )
  if (!result) return false
  const failure = result.failures[0]
  if (failure) useApp.getState().toast(failure.reason, { kind: "error" })
  if (result.createdIds.length > 0) useEditor.getState().select(result.createdIds)
  return result.createdIds.length > 0
}

/** Plays the whole thing from the top, bringing the preview back first if it was shrunk away. */
export function watchFromStart(): void {
  const view = useView.getState()
  if (!view.editing && view.minimized) view.setMinimized(false)
  const editor = useEditor.getState()
  editor.seek(0)
  editor.play()
}

/**
 * Whether the timeline is there to be worked on. With the editor closed its
 * clips can't be seen, so nothing may cut, delete or reselect them unseen.
 */
function editorOpen(): boolean {
  return useView.getState().editing
}

/** The three ways a project's window can be: just the chat, the chat with the preview, the full editor. */
export type View = "chat" | "watch" | "edit"

/** Clips are something to watch. So is a composition that can't be read: the preview says what is wrong. */
export function watchable(project: ProjectState | null): boolean {
  return !!project && (project.composition.clips.length > 0 || !project.composition.root)
}

export function viewOf(state: { editing: boolean; minimized: boolean }, canWatch: boolean): View {
  if (state.editing) return "edit"
  return canWatch && !state.minimized ? "watch" : "chat"
}

/** Goes straight to a view, from whichever one is showing. */
export function showView(view: View): void {
  const state = useView.getState()
  const canWatch = watchable(useApp.getState().project)
  if (viewOf(state, canWatch) === view) return
  if (view === "edit") return state.show({ editing: true })
  if (view === "watch") return state.show({ editing: false, minimized: false })
  // With nothing to watch yet the chat is already all there is. The preview should still arrive when there is.
  state.show(canWatch ? { editing: false, minimized: true } : { editing: false })
}

export function toggleSnapping(): void {
  const { settings, setSettings } = useApp.getState()
  void setSettings({ snapping: !settings.snapping })
}

export async function openProject(path?: string): Promise<void> {
  await attempt(api.invoke("project:open", path), "Couldn't open that project.")
}

export function closeProject(): void {
  void attempt(api.invoke("project:close"))
}

function typingTarget(): HTMLElement | null {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return null
  if (active.isContentEditable) return active
  if (active instanceof HTMLTextAreaElement) return active
  if (active instanceof HTMLInputElement) {
    return ["checkbox", "radio", "range", "button"].includes(active.type) ? null : active
  }
  return null
}

export function isTyping(): boolean {
  return typingTarget() !== null
}

/** Menu items arrive here. Text commands go to a focused text field first. */
export function runMenuCommand(command: MenuCommand): void {
  const app = useApp.getState()
  const editor = useEditor.getState()
  const inProject = app.project !== null
  const typing = isTyping()

  switch (command) {
    case "new-project":
      return app.openDialog("new-project")
    case "open-project":
      return void openProject()
    case "settings":
      return app.openDialog("settings")
    case "undo":
      return typing ? void document.execCommand("undo") : undo()
    case "redo":
      return typing ? void document.execCommand("redo") : redo()
    case "select-all":
      if (typing) return void document.execCommand("selectAll")
      return editorOpen() ? selectAll() : undefined
    case "delete":
      if (typing) return void document.execCommand("delete")
      return editorOpen() ? void deleteSelection() : undefined
  }
  if (!inProject) return
  switch (command) {
    case "view-chat":
      return showView("chat")
    case "view-watch":
      return showView("watch")
    case "view-edit":
      return showView("edit")
  }
  // The rest of the editing commands need the timeline in view.
  const needsEditor = ["split", "duplicate", "bring-to-front", "send-to-back", "toggle-snapping", "zoom-in", "zoom-out", "zoom-fit"]
  if (needsEditor.includes(command) && !editorOpen()) {
    return
  }
  switch (command) {
    case "close-project":
      return closeProject()
    case "import-media":
      return void importMedia()
    case "export":
      return app.openDialog("export")
    case "split":
      return void splitAtPlayhead()
    case "duplicate":
      return void duplicateSelection()
    case "bring-to-front":
      return void restackSelection("front")
    case "send-to-back":
      return void restackSelection("back")
    case "deselect":
      return editor.select([])
    case "play-pause":
      return editor.togglePlay()
    case "zoom-in":
      return editor.zoomBy(1.4)
    case "zoom-out":
      return editor.zoomBy(1 / 1.4)
    case "zoom-fit":
      return editor.zoomFit()
    case "new-chat":
      return void useChat.getState().newThread()
    case "focus-chat":
      return useChat.getState().focus()
    case "toggle-snapping":
      return toggleSnapping()
  }
}

/** Single-key shortcuts. They only apply when the user isn't typing. */
export function handleKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || isTyping()) return
  if (useApp.getState().project === null || useApp.getState().dialog !== null) return
  // Leave keys alone while a menu, dialog or popover has them.
  if ((event.target as HTMLElement | null)?.closest?.('[role="menu"],[role="dialog"],[role="listbox"]')) return
  const editor = useEditor.getState()
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey

  if (event.key === " " && plain) {
    // Space on a focused button would press it as well as play.
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      document.activeElement.blur()
    }
    event.preventDefault()
    return editor.togglePlay()
  }
  if ((event.key === "Backspace" || event.key === "Delete") && plain) {
    if (!editorOpen()) return
    event.preventDefault()
    return void deleteSelection()
  }
  if (event.key === "Escape" && plain) return editor.select([])
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    const direction = event.key === "ArrowLeft" ? -1 : 1
    return stepFrames(direction * (event.shiftKey ? Math.round(fps()) : 1))
  }
  if (event.key === "Home" && plain) return editor.seek(0)
  if (event.key === "End" && plain) return editor.seek(composition()?.duration ?? 0)
  if (!plain || event.shiftKey) return
  switch (event.key.toLowerCase()) {
    case "s":
      if (!editorOpen()) return
      event.preventDefault()
      return void splitAtPlayhead()
    case "n":
      if (!editorOpen()) return
      event.preventDefault()
      return toggleSnapping()
    case "=":
    case "+":
      return editorOpen() ? editor.zoomBy(1.4) : undefined
    case "-":
      return editorOpen() ? editor.zoomBy(1 / 1.4) : undefined
    case "k":
      return editor.pause()
    case "/":
      event.preventDefault()
      return useChat.getState().focus()
  }
}
