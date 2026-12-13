import { create } from "zustand"

import { useEditor } from "./editor"

/**
 * How much of the editor a project's window is showing. A project opens as a
 * conversation; the preview and the editor are there when they are wanted.
 * Each project remembers how it was left.
 */
interface ViewState {
  path: string | null
  /** The full editor, rather than the conversation with a preview beside it. */
  editing: boolean
  /** The preview tucked into the title bar. Only means something outside the editor. */
  minimized: boolean
  /** The preview column's width beside the chat, once the person has dragged it. */
  watchWidth: number | null
  /** The project's media, open from the title bar. Not remembered. */
  mediaOpen: boolean

  load: (path: string | null) => void
  setEditing: (editing: boolean) => void
  /** Both at once, so the window goes straight to the new arrangement. */
  show: (patch: { editing?: boolean; minimized?: boolean }) => void
  setMinimized: (minimized: boolean) => void
  setWatchWidth: (width: number | null) => void
  setMediaOpen: (open: boolean) => void
}

interface Stored {
  editing?: boolean
  minimized?: boolean
  watchWidth?: number | null
  /** The timeline's scale and place, once the person has set their own. */
  timeline?: { zoom: number; scroll: number } | null
}

const key = (path: string): string => `chop:view:${path}`

function read(path: string): Stored {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(key(path)) ?? "null")
    return stored && typeof stored === "object" ? (stored as Stored) : {}
  } catch {
    return {}
  }
}

export const useView = create<ViewState>()((set, get) => {
  function save(): void {
    const { path, editing, minimized, watchWidth } = get()
    if (!path) return
    const editor = useEditor.getState()
    const timeline = editor.fit ? null : { zoom: editor.pxPerSecond, scroll: Math.round(editor.timelineScroll) }
    const stored: Stored = { editing, minimized, watchWidth, timeline }
    window.localStorage.setItem(key(path), JSON.stringify(stored))
  }

  function change(patch: Partial<Pick<ViewState, "editing" | "minimized" | "watchWidth">>): void {
    set(patch)
    save()
  }

  // The timeline's scale lives with the editor; it is written down from here, once it has settled.
  let pending = 0
  useEditor.subscribe((state, previous) => {
    if (
      state.fit === previous.fit &&
      state.pxPerSecond === previous.pxPerSecond &&
      state.timelineScroll === previous.timelineScroll
    ) {
      return
    }
    window.clearTimeout(pending)
    pending = window.setTimeout(save, 300)
  })

  return {
    path: null,
    editing: false,
    minimized: false,
    watchWidth: null,
    mediaOpen: false,

    load(path) {
      const stored = path ? read(path) : {}
      const timeline = stored.timeline
      const kept = !!timeline && Number.isFinite(timeline.zoom) && timeline.zoom > 0
      useEditor.setState(
        kept
          ? { fit: false, pxPerSecond: timeline.zoom, timelineScroll: Math.max(0, Number(timeline.scroll) || 0) }
          : { fit: true, timelineScroll: 0 }
      )
      // Neither the last project's scale nor the one just read needs writing down.
      window.clearTimeout(pending)
      set({
        mediaOpen: false,
        path,
        editing: stored.editing === true,
        minimized: stored.minimized === true,
        watchWidth: typeof stored.watchWidth === "number" && stored.watchWidth > 0 ? stored.watchWidth : null,
      })
    },
    setEditing: (editing) => change({ editing }),
    show: (patch) => change(patch),
    setMinimized: (minimized) => change({ minimized }),
    setWatchWidth: (watchWidth) => change({ watchWidth }),
    setMediaOpen: (mediaOpen) => set({ mediaOpen }),
  }
})
