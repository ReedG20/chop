import { timecode } from "@/lib/time"
import { useApp } from "@/store/app"
import { useEditor } from "@/store/editor"

import { RollingText, useChangeRoll, type Roll } from "./RollingText"

/**
 * Changes closer together than this are a scrub, a held arrow key or playback,
 * and are shown plainly: a roll would only trail behind them.
 */
const STEADY_MS = 140

/**
 * How the playhead last moved. A jump (a click on the ruler or the map, Home,
 * End, a single frame step, undo) rolls; playback, the moment it stops, and a
 * drag after its first move do not.
 *
 * Kept outside React, from the store's own change events, because it depends
 * on when each change came and on whether a pointer is held down.
 */
let last = { playhead: useEditor.getState().playhead, roll: 0 as Roll }
let changedAt = 0
let held = false
let movedWhileHeld = false

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => ((held = true), (movedWhileHeld = false)), true)
  const release = (): void => void (held = false)
  window.addEventListener("pointerup", release, true)
  window.addEventListener("pointercancel", release, true)
}

useEditor.subscribe((state, previous) => {
  if (state.playhead === previous.playhead) return
  const now = performance.now()
  const steady = now - changedAt >= STEADY_MS
  const dragging = held && movedWhileHeld
  changedAt = now
  if (held) movedWhileHeld = true
  const still = !state.playing && !previous.playing
  last = {
    playhead: state.playhead,
    roll: still && steady && !dragging ? (state.playhead > previous.playhead ? 1 : -1) : 0,
  }
})

/** Where the playhead is, as a timecode whose digits roll when it jumps. */
export function PlayheadTime({ className }: { className?: string }) {
  const playhead = useEditor((state) => state.playhead)
  const roll = last.playhead === playhead ? last.roll : 0
  return <RollingText text={timecode(playhead)} roll={roll} className={className} />
}

/** How long the composition is. Every change rolls: it only changes by an edit. */
export function LengthTime({ className }: { className?: string }) {
  const length = useApp((state) => state.project?.composition.duration ?? 0)
  const roll = useChangeRoll(length)
  return <RollingText text={timecode(length)} roll={roll} className={className} />
}
