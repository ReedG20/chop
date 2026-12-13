import { create } from "zustand"

import type { Clip, Composition } from "@workspace/composition"

import { playback } from "@/lib/playback"
import { transport, type SeekMode } from "@/lib/transport"

import { useApp } from "./app"

export const MIN_ZOOM = 2
export const MAX_ZOOM = 800
/** Where time zero sits: a little in from the panel's edge, so the playhead isn't cut in half there. */
export const TIMELINE_ORIGIN = 16

interface EditorState {
  /** Seconds. The store is the truth while paused; playback's clock is while playing. */
  playhead: number
  playing: boolean
  muted: boolean
  /** Clip keys. */
  selection: string[]
  pxPerSecond: number
  /**
   * True while the timeline's scale is Chop's own pick: the whole composition
   * across the panel. Opening the editor fits again for as long as it is. Once
   * the person zooms, the scale and place are theirs and are kept as they left them.
   */
  fit: boolean
  /** Where the timeline was scrolled to, for when it is next opened. */
  timelineScroll: number
  /** Width of the timeline's scrolling area, kept here so zoom-to-fit can use it. */
  viewportWidth: number
  side: "media" | "inspector"

  seek: (time: number, mode?: SeekMode) => void
  play: () => void
  pause: () => void
  togglePlay: () => void
  setMuted: (muted: boolean) => void
  select: (keys: string[]) => void
  toggleSelect: (key: string) => void
  setZoom: (pxPerSecond: number) => void
  zoomBy: (factor: number) => void
  /** Fits the composition to `width`, or to the timeline as it stands. */
  zoomFit: (width?: number) => void
  reset: () => void
}

export function composition(): Composition | null {
  return useApp.getState().project?.composition ?? null
}

export function compositionDuration(): number {
  return composition()?.duration ?? 0
}

export function fps(): number {
  return composition()?.root?.fps || 30
}

function clampTime(time: number): number {
  const end = compositionDuration()
  return Math.min(Math.max(0, Number.isFinite(time) ? time : 0), end)
}

/** The nearest frame: what the export will show there, and what a split will cut on. */
function onFrame(time: number): number {
  const rate = fps()
  return clampTime(Math.round(time * rate) / rate)
}

function clampZoom(pxPerSecond: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pxPerSecond))
}

export const useEditor = create<EditorState>()((set, get) => ({
  playhead: 0,
  playing: false,
  muted: false,
  selection: [],
  pxPerSecond: 80,
  fit: true,
  timelineScroll: 0,
  viewportWidth: 0,
  side: "media",

  seek(time, mode = "commit") {
    const next = onFrame(time)
    if (get().playing) {
      playback.stop()
      set({ playing: false })
    }
    set({ playhead: next })
    transport.seek(next, mode)
  },

  play() {
    const end = compositionDuration()
    if (end <= 0 || get().playing) return
    // Playing from the last frame starts over, as every player does.
    if (get().playhead >= end - 1 / fps()) {
      set({ playhead: 0 })
      transport.seek(0, "commit")
    }
    set({ playing: true })
    playback.start(get().playhead)
  },

  pause() {
    const reached = playback.stop()
    if (reached === null) {
      set({ playing: false })
      return
    }
    // Come to rest on a frame, and have the preview show exactly that frame.
    const time = onFrame(reached)
    set({ playing: false, playhead: time })
    transport.seek(time, "commit")
  },

  togglePlay() {
    if (get().playing) get().pause()
    else get().play()
  },

  setMuted(muted) {
    transport.setMuted(muted)
    playback.setMuted(muted)
    set({ muted })
  },

  select(keys) {
    const current = get().selection
    if (keys.length === current.length && keys.every((key, index) => key === current[index])) return
    set({ selection: keys })
  },

  toggleSelect(key) {
    const current = get().selection
    get().select(current.includes(key) ? current.filter((k) => k !== key) : [...current, key])
  },

  setZoom: (pxPerSecond) => set({ pxPerSecond: clampZoom(pxPerSecond), fit: false }),

  zoomBy: (factor) => get().setZoom(get().pxPerSecond * factor),

  zoomFit(viewport = get().viewportWidth) {
    const width = viewport - TIMELINE_ORIGIN - 64
    const length = compositionDuration()
    if (width > 0 && length > 0) set({ pxPerSecond: clampZoom(width / length), fit: true, timelineScroll: 0 })
  },

  reset() {
    playback.stop()
    set({ playhead: 0, playing: false, selection: [], side: "media" })
  },
}))

// While playing, the playhead is wherever playback's clock says it is.
playback.listen((time, ended) => {
  const state = useEditor.getState()
  if (!state.playing) return
  if (ended) {
    useEditor.setState({ playing: false, playhead: time })
    transport.seek(time, "commit")
  } else if (Math.abs(time - state.playhead) > 0.004) {
    useEditor.setState({ playhead: time })
  }
})

export function selectedClips(): Clip[] {
  const keys = new Set(useEditor.getState().selection)
  return (composition()?.clips ?? []).filter((clip) => keys.has(clip.key))
}
