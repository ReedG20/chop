import { useRef, useState } from "react"
import {
  ArrowShrink02Icon,
  Redo02Icon,
  SidebarBottomIcon,
  Undo02Icon,
  VolumeHighIcon,
  VolumeMute02Icon,
} from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { Clip } from "@workspace/composition"

import { redo, undo } from "@/lib/commands"
import { timecode } from "@/lib/time"
import { useApp } from "@/store/app"
import { useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { Icon, IconButton } from "../ui"
import { FILL } from "./ClipView"
import { Issues, PlayButton } from "./Toolbar"

const NO_CLIPS: Clip[] = []
/** The height the lanes are drawn in. */
const MAP_HEIGHT = 26

function MapPlayhead() {
  const playhead = useEditor((state) => state.playhead)
  const length = useApp((state) => state.project?.composition.duration ?? 0)
  if (length <= 0) return null
  return (
    <div
      className="pointer-events-none absolute -inset-y-[3px] z-10 -ml-px w-[2px] rounded-full bg-seal"
      style={{ left: `${Math.min(1, playhead / length) * 100}%` }}
    />
  )
}

/**
 * The whole timeline at a glance: every clip as a sliver in its lane, in its
 * colour. It is the preview's scrub bar, and the hint that there is a
 * timeline to open.
 */
function TimelineMap() {
  const clips = useApp((state) => state.project?.composition.clips ?? NO_CLIPS)
  const length = useApp((state) => state.project?.composition.duration ?? 0)
  const area = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const [hover, setHover] = useState<number | null>(null)

  const lanes = clips.reduce((most, clip) => Math.max(most, clip.track + 1), 1)
  const gap = lanes > 4 ? 1 : 2
  const laneHeight = Math.min(8, Math.max(1.5, (MAP_HEIGHT - gap * (lanes - 1)) / lanes))
  const top = Math.max(0, (MAP_HEIGHT - (lanes * laneHeight + gap * (lanes - 1))) / 2)

  /** How far along the composition a point on screen is, from 0 to 1. */
  function along(clientX: number): number {
    const box = area.current?.getBoundingClientRect()
    if (!box || box.width <= 0) return 0
    return Math.min(1, Math.max(0, (clientX - box.left) / box.width))
  }

  return (
    <div
      data-testid="timeline-map"
      className="relative h-[34px] cursor-pointer rounded-[10px] bg-foreground/[0.04] px-2 py-1 hover:bg-foreground/[0.06]"
      onPointerDown={(event) => {
        if (event.button !== 0 || length <= 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        dragging.current = true
        setHover(null)
        useEditor.getState().seek(along(event.clientX) * length, "drag")
      }}
      onPointerMove={(event) => {
        if (dragging.current) useEditor.getState().seek(along(event.clientX) * length, "drag")
        else setHover(along(event.clientX))
      }}
      onPointerUp={(event) => {
        if (!dragging.current) return
        dragging.current = false
        useEditor.getState().seek(along(event.clientX) * length, "commit")
      }}
      onPointerCancel={() => (dragging.current = false)}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={() => useView.getState().setEditing(true)}
    >
      <div ref={area} className="relative h-full">
        {length > 0 &&
          clips.map((clip) => (
            <div
              key={clip.key}
              className={cn("absolute", FILL[clip.kind])}
              style={{
                left: `${(clip.start / length) * 100}%`,
                // A hair short of its length, so clips that meet stay two shapes.
                width: `max(2px, calc(${(clip.duration / length) * 100}% - 1px))`,
                top: top + clip.track * (laneHeight + gap),
                height: laneHeight,
                borderRadius: Math.min(3, laneHeight / 2),
              }}
            />
          ))}
        {hover !== null && (
          <div
            className="pointer-events-none absolute -inset-y-[3px] -ml-px w-[2px] rounded-full bg-foreground/25"
            style={{ left: `${hover * 100}%` }}
          />
        )}
        <MapPlayhead />
      </div>
    </div>
  )
}

function Time() {
  const playhead = useEditor((state) => state.playhead)
  const length = useApp((state) => state.project?.composition.duration ?? 0)
  return (
    <div className="pl-1.5 font-mono text-sm whitespace-nowrap" data-testid="watch-timecode">
      <span className="font-medium">{timecode(playhead)}</span>
      <span className="text-muted-foreground @max-[420px]/strip:hidden"> / {timecode(length)}</span>
    </div>
  )
}

/**
 * What sits under the preview while the editor is closed: enough to watch
 * with, and the way in to the editor.
 */
export function Strip() {
  const canUndo = useApp((state) => state.project?.canUndo ?? false)
  const canRedo = useApp((state) => state.project?.canRedo ?? false)
  const undoLabel = useApp((state) => state.project?.undoLabel ?? null)
  const redoLabel = useApp((state) => state.project?.redoLabel ?? null)
  const muted = useEditor((state) => state.muted)

  return (
    <div className="@container/strip flex h-full flex-col gap-1.5 px-2 py-2.5" data-testid="strip">
      <TimelineMap />
      <div className="flex items-center gap-0.5">
        <PlayButton testid="watch-play" />
        <Time />
        <Issues />
        <div className="flex-1" />
        <IconButton
          icon={Undo02Icon}
          label={undoLabel ? `Undo: ${undoLabel}` : "Undo"}
          shortcut="⌘Z"
          side="top"
          disabled={!canUndo}
          data-testid="watch-undo"
          onClick={undo}
        />
        <IconButton
          icon={Redo02Icon}
          label={redoLabel ? `Redo: ${redoLabel}` : "Redo"}
          shortcut="⇧⌘Z"
          side="top"
          disabled={!canRedo}
          className="@max-[420px]/strip:hidden"
          onClick={redo}
        />
        <IconButton
          icon={muted ? VolumeMute02Icon : VolumeHighIcon}
          label={muted ? "Turn sound on" : "Mute"}
          tooltip={false}
          side="top"
          className="@max-[480px]/strip:hidden"
          onClick={() => useEditor.getState().setMuted(!muted)}
        />
        <IconButton
          icon={ArrowShrink02Icon}
          label="Shrink the preview"
          side="top"
          data-testid="minimize-preview"
          onClick={() => useView.getState().setMinimized(true)}
        />
        <Button
          variant="secondary"
          className="ml-1.5 gap-1.5 px-3"
          data-testid="open-editor"
          onClick={() => useView.getState().setEditing(true)}
        >
          <Icon icon={SidebarBottomIcon} size={16} />
          Edit
        </Button>
      </div>
    </div>
  )
}
