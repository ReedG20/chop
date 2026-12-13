import {
  Alert02Icon,
  ArrowDown01Icon,
  Copy01Icon,
  Delete02Icon,
  MagnetIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  Redo02Icon,
  Scissor01Icon,
  SearchAddIcon,
  SearchMinusIcon,
  Undo02Icon,
  VolumeHighIcon,
  VolumeMute02Icon,
} from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"

import {
  deleteSelection,
  duplicateSelection,
  redo,
  splitAtPlayhead,
  stepFrames,
  toggleSnapping,
  undo,
} from "@/lib/commands"
import { timecode } from "@/lib/time"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { MAX_ZOOM, MIN_ZOOM, useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { Icon, IconButton } from "../ui"

export function Issues() {
  const issues = useApp((state) => state.project?.composition.issues ?? [])
  if (issues.length === 0) return null
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" className="gap-1.5 px-2.5 text-muted-foreground" data-testid="issues" />}
      >
        <Icon icon={Alert02Icon} size={16} className="text-seal" />
        <span className="@max-[900px]/toolbar:hidden">
          {issues.length === 1 ? "1 thing to check" : `${issues.length} things to check`}
        </span>
        <span className="hidden @max-[900px]/toolbar:inline">{issues.length}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] gap-3 p-4">
        <p className="text-sm font-medium">Chop read the composition, with caveats</p>
        <ul className="selectable flex max-h-52 flex-col gap-1.5 overflow-y-auto text-sm text-muted-foreground">
          {issues.slice(0, 20).map((issue, index) => (
            <li key={index} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
              {issue.message}
            </li>
          ))}
        </ul>
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={() => {
            const chat = useChat.getState()
            chat.setDraft(
              `Please fix these problems in the composition:\n${issues
                .slice(0, 20)
                .map((issue) => `- ${issue.message}`)
                .join("\n")}`
            )
            chat.focus()
          }}
        >
          Ask Chop to fix them
        </Button>
      </PopoverContent>
    </Popover>
  )
}

function Timecode() {
  const playhead = useEditor((state) => state.playhead)
  const length = useApp((state) => state.project?.composition.duration ?? 0)
  return (
    <div className="pl-1.5 font-mono text-sm whitespace-nowrap" data-testid="timecode">
      <span className="font-medium">{timecode(playhead)}</span>
      <span className="text-muted-foreground @max-[700px]/toolbar:hidden"> / {timecode(length)}</span>
    </div>
  )
}

export function PlayButton({ testid = "play" }: { testid?: string }) {
  const playing = useEditor((state) => state.playing)
  return (
    <IconButton
      icon={playing ? PauseIcon : PlayIcon}
      label={playing ? "Pause" : "Play"}
      tooltip={false}
      shortcut="Space"
      side="top"
      iconSize={20}
      data-testid={testid}
      className="text-foreground"
      onClick={() => useEditor.getState().togglePlay()}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault()
          stepFrames(event.key === "ArrowLeft" ? -1 : 1)
        }
      }}
    />
  )
}

/**
 * Everything that acts on the timeline, in one row: transport on the left,
 * editing tools in the middle, the view on the right. Groups are set apart by
 * space, not by rules.
 */
export function TimelineToolbar() {
  const snapping = useApp((state) => state.settings.snapping)
  const canUndo = useApp((state) => state.project?.canUndo ?? false)
  const canRedo = useApp((state) => state.project?.canRedo ?? false)
  const undoLabel = useApp((state) => state.project?.undoLabel ?? null)
  const redoLabel = useApp((state) => state.project?.redoLabel ?? null)
  const hasSelection = useEditor((state) => state.selection.length > 0)
  const muted = useEditor((state) => state.muted)
  const pxPerSecond = useEditor((state) => state.pxPerSecond)
  const editor = useEditor.getState()
  // The slider moves through zoom levels evenly by ratio, not by pixels.
  const position = Math.log(pxPerSecond / MIN_ZOOM) / Math.log(MAX_ZOOM / MIN_ZOOM)

  return (
    <div className="@container/toolbar shrink-0">
      {/* Equal side columns keep the tools centred; each side still gets the room its contents need. */}
      <div className="grid h-[52px] grid-cols-[1fr_auto_1fr] items-center gap-3 pr-2 pl-2.5">
        <div className="flex items-center gap-1">
          <PlayButton />
          <IconButton
            icon={PreviousIcon}
            label="Back to the start"
            shortcut="Home"
            side="top"
            onClick={() => editor.seek(0)}
          />
          <Timecode />
          <Issues />
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-0.5">
            <IconButton
              icon={Scissor01Icon}
              label="Split at playhead"
              shortcut="S"
              side="top"
              data-testid="split"
              onClick={() => void splitAtPlayhead()}
            />
            <IconButton
              icon={Copy01Icon}
              label="Duplicate"
              shortcut="⌘D"
              side="top"
              disabled={!hasSelection}
              onClick={() => void duplicateSelection()}
            />
            <IconButton
              icon={Delete02Icon}
              label="Delete"
              tooltip={false}
              shortcut="⌫"
              side="top"
              disabled={!hasSelection}
              data-testid="delete"
              onClick={() => void deleteSelection()}
            />
          </div>
          <IconButton
            icon={MagnetIcon}
            label={snapping ? "Snapping is on" : "Snapping is off"}
            shortcut="N"
            side="top"
            active={snapping}
            onClick={toggleSnapping}
          />
          <div className="flex items-center gap-0.5">
            <IconButton
              icon={Undo02Icon}
              label={undoLabel ? `Undo: ${undoLabel}` : "Undo"}
              shortcut="⌘Z"
              side="top"
              disabled={!canUndo}
              data-testid="undo"
              onClick={undo}
            />
            <IconButton
              icon={Redo02Icon}
              label={redoLabel ? `Redo: ${redoLabel}` : "Redo"}
              shortcut="⇧⌘Z"
              side="top"
              disabled={!canRedo}
              data-testid="redo"
              onClick={redo}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-0.5">
          <IconButton
            icon={muted ? VolumeMute02Icon : VolumeHighIcon}
            label={muted ? "Turn sound on" : "Mute"}
            tooltip={false}
            side="top"
            className="mr-2"
            onClick={() => editor.setMuted(!muted)}
          />
          <Button
            variant="ghost"
            className="px-2.5 text-muted-foreground @max-[760px]/toolbar:hidden"
            onClick={() => editor.zoomFit()}
          >
            Fit
          </Button>
          <IconButton icon={SearchMinusIcon} label="Zoom out" tooltip={false} onClick={() => editor.zoomBy(1 / 1.4)} />
          <input
            type="range"
            aria-label="Zoom"
            min={0}
            max={1}
            step={0.001}
            value={Math.min(1, Math.max(0, position))}
            onChange={(event) =>
              editor.setZoom(MIN_ZOOM * Math.pow(MAX_ZOOM / MIN_ZOOM, Number(event.target.value)))
            }
            className="zoom-slider mx-1 w-24 @max-[840px]/toolbar:hidden"
          />
          <IconButton icon={SearchAddIcon} label="Zoom in" tooltip={false} onClick={() => editor.zoomBy(1.4)} />
          <IconButton
            icon={ArrowDown01Icon}
            label="Close the editor"
            side="top"
            className="ml-2"
            data-testid="close-editor"
            onClick={() => useView.getState().setEditing(false)}
          />
        </div>
      </div>
    </div>
  )
}
