import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { ArrowDown01Icon, FolderLibraryIcon, PauseIcon, PlayIcon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import { api } from "@/lib/api"
import { closeProject, importMedia, showView, viewOf, watchable as canWatch, type View } from "@/lib/commands"
import { useDrop } from "@/lib/drop"
import { GAP, layout, STRIP_HEIGHT, TITLE_BAR, type Pane, type Rect } from "@/lib/layout"
import { useMediaUnderMessage } from "@/lib/mediaPlace"
import { useLinger } from "@/lib/useLinger"
import { useFileDrag } from "@/lib/useFileDrag"
import { useApp } from "@/store/app"
import { useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { ChatPanel } from "./chat/ChatPanel"
import { ExportButton } from "./ExportButton"
import { Preview } from "./preview/Preview"
import { Segmented } from "./Segmented"
import { Corners } from "./ink"
import { MediaBin } from "./side/MediaBin"
import { SidePanel } from "./side/SidePanel"
import { Strip } from "./timeline/Strip"
import { Timeline } from "./timeline/Timeline"
import { PlayheadTime } from "./Timecode"
import { Icon } from "./ui"

/** How long panels take to move from one arrangement to the next. */
const MOVE_MS = 460
/** Quick away, slow to settle: the panels land rather than stop. */
const MOVE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)"

function useStoredSize(key: string, initial: number): [number, (value: number) => void] {
  const [value, setValue] = useState(() => {
    const stored = Number(window.localStorage.getItem(`chop:${key}`))
    return Number.isFinite(stored) && stored > 0 ? stored : initial
  })
  const set = useCallback(
    (next: number) => {
      setValue(next)
      window.localStorage.setItem(`chop:${key}`, String(Math.round(next)))
    },
    [key]
  )
  return [value, set]
}

/** True from the moment `arrangement` changes until the panels have finished moving. */
function useMoving(arrangement: string, ms: number): boolean {
  const [seen, setSeen] = useState(arrangement)
  const [moving, setMoving] = useState(false)
  if (seen !== arrangement) {
    setSeen(arrangement)
    setMoving(true)
  }
  useEffect(() => {
    if (!moving) return
    const timer = window.setTimeout(() => setMoving(false), ms + 60)
    return () => window.clearTimeout(timer)
  }, [moving, arrangement, ms])
  return moving
}

/** One panel, placed by the layout. It moves when the arrangement does and otherwise just follows. */
function Panel({
  pane,
  moving,
  ms,
  radius,
  className,
  children,
  ...props
}: {
  pane: Pane
  moving: boolean
  ms: number
  radius?: number
} & React.ComponentProps<"div">) {
  const move = `${ms}ms ${MOVE_EASE}`
  return (
    <div
      {...props}
      inert={!pane.shown}
      className={cn("panel absolute", className)}
      style={{
        left: pane.left,
        top: pane.top,
        width: pane.width,
        height: pane.height,
        opacity: pane.shown ? 1 : 0,
        borderRadius: radius,
        transition: moving
          ? `left ${move}, top ${move}, width ${move}, height ${move}, border-radius ${move}, opacity ${Math.round(ms * 0.6)}ms ease`
          : undefined,
      }}
    >
      {children}
    </div>
  )
}

/** The gap between two panels. Dragging it resizes the panel it belongs to. */
function Splitter({
  axis,
  rect,
  value,
  onChange,
  onReset,
  min,
  max,
  invert = false,
  label,
}: {
  axis: "x" | "y"
  rect: Rect
  value: number
  onChange: (value: number) => void
  /** Double-click: back to the size Chop would pick. */
  onReset?: () => void
  min: number
  max: number
  /** True when dragging toward the origin makes the pane bigger. */
  invert?: boolean
  label: string
}) {
  const start = useRef<{ pointer: number; value: number } | null>(null)
  const clamp = (next: number): number => Math.min(max, Math.max(min, next))
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      style={rect}
      onPointerDown={(event) => {
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { pointer: axis === "x" ? event.clientX : event.clientY, value }
      }}
      onPointerMove={(event) => {
        if (!start.current) return
        const delta = (axis === "x" ? event.clientX : event.clientY) - start.current.pointer
        if (Math.abs(delta) < 1) return
        onChange(clamp(start.current.value + (invert ? -delta : delta)))
      }}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const grow = axis === "x" ? "ArrowRight" : "ArrowDown"
        const shrink = axis === "x" ? "ArrowLeft" : "ArrowUp"
        if (event.key !== grow && event.key !== shrink) return
        event.preventDefault()
        event.stopPropagation()
        const direction = (event.key === grow ? 1 : -1) * (invert ? -1 : 1)
        onChange(clamp(value + direction * 16))
      }}
      className={cn(
        "group absolute z-40 flex items-center justify-center outline-none",
        axis === "x" ? "cursor-col-resize" : "cursor-row-resize"
      )}
    >
      {/* The gap is the handle. A wider strip around it catches the pointer, and a grip shows on hover. */}
      <div className={cn("absolute", axis === "x" ? "inset-y-0 -inset-x-[3px]" : "inset-x-0 -inset-y-[3px]")} />
      <div
        className={cn(
          "rounded-full bg-foreground/0 transition-colors group-hover:bg-foreground/25 group-focus-visible:bg-foreground/45 group-active:bg-foreground/45",
          axis === "x" ? "h-10 w-[3px]" : "h-[3px] w-10"
        )}
      />
    </div>
  )
}

function MiniTime() {
  return <PlayheadTime className="font-mono text-xs" />
}

/**
 * What is left of a minimised preview: a chip in the title bar. The preview
 * itself shrinks into the chip's empty slot and goes on playing there.
 */
function MiniPlayer({ aspect, onSlot }: { aspect: number; onSlot: (slot: Rect | null) => void }) {
  const slot = useRef<HTMLDivElement>(null)
  const playing = useEditor((state) => state.playing)
  const restore = (): void => useView.getState().setMinimized(false)

  // The slot sits wherever the title bar puts it, so it is measured, every time that could change.
  useLayoutEffect(() => {
    const box = slot.current?.getBoundingClientRect()
    if (box) onSlot({ left: box.left, top: box.top, width: box.width, height: box.height })
  })
  useEffect(() => () => onSlot(null), [onSlot])

  return (
    <div
      data-testid="mini-player"
      className="no-drag flex h-9 items-center gap-0.5 rounded-xl bg-foreground/[0.07] pr-1 pl-1 animate-in fade-in-0 duration-300"
    >
      <div ref={slot} className="h-7 shrink-0" style={{ width: Math.round(28 * Math.min(Math.max(aspect, 0.6), 1.9)) }} />
      <button
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => useEditor.getState().togglePlay()}
        className="ml-0.5 flex size-7 items-center justify-center rounded-[9px] outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <Icon icon={playing ? PauseIcon : PlayIcon} size={16} />
      </button>
      <button
        aria-label="Show the preview"
        data-testid="restore-preview"
        onClick={restore}
        className="flex h-7 items-center rounded-[9px] px-1.5 text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <MiniTime />
      </button>
    </div>
  )
}

/**
 * Chat, Watch, Edit: where the window is, and one press to either of the
 * others. Watch is only offered once there is something to watch.
 */
function ViewSwitch({ watchable }: { watchable: boolean }) {
  const editing = useView((state) => state.editing)
  const minimized = useView((state) => state.minimized)
  const options: { value: View; label: string }[] = [
    { value: "chat", label: "Chat" },
    ...(watchable ? [{ value: "watch" as const, label: "Watch" }] : []),
    { value: "edit", label: "Edit" },
  ]
  return (
    <Segmented<View>
      label="View"
      testid="view"
      value={viewOf({ editing, minimized }, watchable)}
      options={options}
      onChange={showView}
      className="no-drag mx-1.5 bg-foreground/[0.07]"
    />
  )
}

/**
 * The project's media: the footage, sound and pictures the video is made from.
 * It belongs to the project, so it sits by the project's name, and is the same
 * list the editor's side panel shows.
 */
function MediaButton() {
  const open = useView((state) => state.mediaOpen)
  // A project only just started has its media laid out under the message box instead.
  const elsewhere = useMediaUnderMessage()
  const count = useApp((state) => state.project?.media.filter((asset) => !asset.generated).length ?? 0)
  if (elsewhere) return null
  return (
    <Popover open={open} onOpenChange={(next) => useView.getState().setMediaOpen(next)}>
      <PopoverTrigger
        data-testid="media-button"
        className="no-drag flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-foreground/[0.07] aria-expanded:text-foreground"
      >
        <Icon icon={FolderLibraryIcon} size={16} />
        Media
        {count > 0 && <span className="tabular text-xs font-normal opacity-70">{count}</span>}
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-[340px] gap-0 overflow-hidden p-0" data-testid="media-popover">
        <div className="flex max-h-[min(480px,calc(100vh-96px))] min-h-0 flex-col pt-2">
          <MediaBin />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function TitleBar({
  mini,
  aspect,
  watchable,
  onSlot,
}: {
  mini: boolean
  aspect: number
  watchable: boolean
  onSlot: (slot: Rect | null) => void
}) {
  const name = useApp((state) => state.project?.name ?? "")
  const path = useApp((state) => state.project?.path ?? "")
  const root = useApp((state) => state.project?.composition.root ?? null)
  const openDialog = useApp((state) => state.openDialog)

  return (
    <header className="drag absolute inset-x-0 top-0 flex items-center gap-1 pr-2.5 pl-[86px]" style={{ height: TITLE_BAR }}>
      {/* On the left, the project and what it is made of. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="project-menu"
          className="no-drag flex h-8 max-w-[320px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold outline-none hover:bg-foreground/[0.07] focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-foreground/[0.07]"
        >
          <span className="truncate">{name}</span>
          <Icon icon={ArrowDown01Icon} size={14} className="shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuItem onClick={() => void api.invoke("app:reveal", `${path}/index.html`)}>
            Show in Finder
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => openDialog("settings")}>Settings</DropdownMenuItem>
          <DropdownMenuItem onClick={closeProject}>Close project</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <MediaButton />
      {root && (
        <span className="tabular truncate pl-2 text-xs text-muted-foreground" data-testid="format">
          {root.width} × {root.height}, {root.fps} fps
        </span>
      )}
      <div className="flex-1" />
      {/* On the right, how it is being looked at, and the way out. */}
      {mini && <MiniPlayer aspect={aspect} onSlot={onSlot} />}
      <ViewSwitch watchable={watchable} />
      <ExportButton />
    </header>
  )
}

/**
 * A project's window. It is four panels (the chat, the preview, the timeline
 * and the side panel) that `layout` places for whatever is being done: just
 * talking, watching, or editing by hand.
 */
export function Editor() {
  const [chatWidth, setChatWidth] = useStoredSize("chat-width", 380)
  const [sideWidth, setSideWidth] = useStoredSize("side-width", 264)
  const [timelineHeight, setTimelineHeight] = useStoredSize("timeline-height", 312)
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight })
  const [slot, setSlot] = useState<Rect | null>(null)
  const dropping = useFileDrag()

  const editing = useView((state) => state.editing)
  const minimized = useView((state) => state.minimized)
  const watchWidth = useView((state) => state.watchWidth)
  const root = useApp((state) => state.project?.composition.root ?? null)
  const watchable = useApp((state) => canWatch(state.project))
  const overMessage = useDrop((state) => state.overMessage)
  // Tests should not have to wait for panels to arrive.
  const ms = useApp((state) => (state.testing ? 0 : MOVE_MS))
  const aspect = root && root.width > 0 && root.height > 0 ? root.width / root.height : 16 / 9

  useEffect(() => {
    const onResize = (): void => setBounds({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  const measured = useCallback((next: Rect | null) => {
    setSlot((current) =>
      current && next && (["left", "top", "width", "height"] as const).every((side) => Math.abs(current[side] - next[side]) < 0.5)
        ? current
        : next
    )
  }, [])

  const placed = layout({
    width: bounds.width,
    height: bounds.height,
    editing,
    watchable,
    minimized,
    aspect,
    chatWidth,
    sideWidth,
    timelineHeight,
    watchWidth,
    slot,
  })
  const { arrangement, chat, preview, timeline, side, limits } = placed
  const moving = useMoving(arrangement, ms)
  // The editor's own parts are only there while it is open, and while it closes.
  const editorMounted = useLinger(editing, ms)
  const stripMounted = useLinger(!editing, ms)
  const mini = arrangement === "mini"
  const fade = { transitionDuration: `${Math.round(ms * 0.55)}ms` }

  return (
    <div
      className="relative h-full overflow-hidden bg-background"
      data-desk
      data-testid="editor"
      data-arrangement={arrangement}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        event.dataTransfer.dropEffect = "copy"
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length === 0) return
        event.preventDefault()
        const paths = [...event.dataTransfer.files].map((file) => api.pathForFile(file)).filter(Boolean)
        void importMedia(paths)
      }}
    >
      <TitleBar mini={mini} aspect={aspect} watchable={watchable} onSlot={measured} />

      <Panel pane={chat} moving={moving} ms={ms}>
        <ChatPanel />
      </Panel>

      <Panel
        pane={preview}
        moving={moving}
        ms={ms}
        radius={mini ? 8 : undefined}
        className={cn(mini && "no-drag z-30 cursor-pointer")}
      >
        <Preview compact={mini} />
      </Panel>

      <Panel pane={timeline} moving={moving} ms={ms}>
        {stripMounted && (
          <div
            className={cn(
              "absolute inset-x-0 top-0 transition-opacity animate-in fade-in-0",
              editing && "pointer-events-none opacity-0"
            )}
            style={{ height: STRIP_HEIGHT, ...fade, animationDuration: fade.transitionDuration }}
          >
            <Strip />
          </div>
        )}
        {editorMounted && (
          <div
            className={cn(
              "absolute inset-0 flex flex-col transition-opacity animate-in fade-in-0",
              !editing && "pointer-events-none opacity-0"
            )}
            style={{ ...fade, animationDuration: fade.transitionDuration }}
          >
            <Timeline open={editing} width={timeline.width} />
          </div>
        )}
      </Panel>

      <Panel pane={side} moving={moving} ms={ms}>
        {editorMounted && <SidePanel />}
      </Panel>

      {!moving && arrangement === "edit" && (
        <>
          <Splitter
            axis="x"
            label="Resize the chat"
            rect={{ left: chat.left + chat.width, top: chat.top, width: GAP, height: chat.height }}
            value={placed.chatWidth}
            onChange={setChatWidth}
            min={limits.chat[0]}
            max={limits.chat[1]}
          />
          <Splitter
            axis="x"
            label="Resize the side panel"
            rect={{ left: side.left - GAP, top: side.top, width: GAP, height: side.height }}
            value={placed.sideWidth}
            onChange={setSideWidth}
            min={limits.side[0]}
            max={limits.side[1]}
            invert
          />
          <Splitter
            axis="y"
            label="Resize the timeline"
            rect={{ left: timeline.left, top: timeline.top - GAP, width: timeline.width, height: GAP }}
            value={placed.timelineHeight}
            onChange={setTimelineHeight}
            min={limits.timeline[0]}
            max={limits.timeline[1]}
            invert
          />
        </>
      )}
      {!moving && arrangement === "watch" && (
        <Splitter
          axis="x"
          label="Resize the preview"
          rect={{ left: preview.left - GAP, top: chat.top, width: GAP, height: chat.height }}
          value={placed.watchWidth}
          onChange={(width) => useView.getState().setWatchWidth(width)}
          onReset={() => useView.getState().setWatchWidth(null)}
          min={limits.watch[0]}
          max={limits.watch[1]}
          invert
        />
      )}

      {dropping && (
        <div
          data-testid="drop-outline"
          className="pointer-events-none fixed inset-(--panel-gap) top-12 z-50 flex items-start justify-center rounded-(--panel-radius) bg-foreground/15 pt-5 backdrop-blur-[2px]"
        >
          {/* Corners drawn round where the files will land, for as long as they are held over it. */}
          <Corners className="inset-3 text-foreground" />
          {/* Up by the project's media, clear of the message box, which stays out as the other place to drop. */}
          {!overMessage && (
            <span className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-xl">
              Drop to add to this project's media
            </span>
          )}
        </div>
      )}
    </div>
  )
}
