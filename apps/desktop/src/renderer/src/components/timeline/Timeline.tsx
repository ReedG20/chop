import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react"

import {
  clamp,
  EPSILON,
  nearestFreeStart,
  quantize,
  resolveMove,
  snap,
  snapTargets,
  trimEnd,
  trimStart,
  type Clip,
  type EditOp,
} from "@workspace/composition"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu"
import { cn } from "@workspace/ui/lib/utils"
import { create } from "zustand"

import type { MediaAsset } from "@shared/types"

import { api } from "@/lib/api"
import {
  addClip,
  applyOps,
  deleteSelection,
  duplicateSelection,
  importMedia,
  restackSelection,
  splitAtPlayhead,
} from "@/lib/commands"
import { ASSET_MIME, assetForSrc, clipSeconds, draggedAsset } from "@/lib/media"
import { rulerScale, rulerTicks } from "@/lib/ruler"
import { rulerLabel, timecode } from "@/lib/time"
import { useTrim } from "@/lib/trim"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { TIMELINE_ORIGIN, useEditor } from "@/store/editor"

import { CLIP_HEIGHT, ClipView, LANE_HEIGHT, TRACK_HEIGHT } from "./ClipView"
import { TimelineToolbar } from "./Toolbar"

const RULER_HEIGHT = 34
/** Room left after the lanes end, so their rounded ends show when scrolled all the way right. */
const LANE_END = 12
/** Empty room after the end of the composition, so there is somewhere to drag to. */
const TAIL_PIXELS = 360
const SNAP_PIXELS = 8
/** The playhead takes a lighter hold on an edge than a clip does, so it can still be placed near one. */
const PLAYHEAD_SNAP_PIXELS = 5
const DRAG_THRESHOLD = 4

/**
 * Where a click on the ruler would put the playhead, while the pointer is over
 * it. Kept out of the timeline's own state: it changes on every pointer move,
 * and only the two small pieces that draw it need to follow.
 */
const useHover = create<{ time: number | null }>(() => ({ time: null }))

interface DraftItem {
  start: number
  duration: number
  track: number
  mediaStart: number
}

type Draft = Map<string, DraftItem>

type Gesture =
  | { kind: "scrub" }
  | {
      kind: "marquee"
      x: number
      y: number
      /** Where the drag began, in the timeline's own coordinates, so scrolling does not move it. */
      time: number
      top: number
      /** What was selected before, when the drag adds to it. */
      base: string[]
      started: boolean
    }
  | {
      kind: "move"
      x: number
      y: number
      time: number
      clip: Clip
      keys: Set<string>
      started: boolean
      additive: boolean
      wasSelected: boolean
      draft: Draft | null
    }
  | {
      kind: "trim"
      edge: "start" | "end"
      clip: Clip
      /** Seconds between where the handle was grabbed and the edge itself. */
      offset: number
      draft: Draft | null
    }

interface Ghost {
  start: number
  duration: number
  track: number
  kind: MediaAsset["kind"]
}

/**
 * The ruler's labels and ticks. Each tick carries its own place as `--x`, and
 * from that and where the pointer stands works out, in `styles/timeline.css`,
 * how far to rise towards it. So the swell under the pointer costs no drawing
 * here: this only changes when the view scrolls or the zoom does.
 */
const Ruler = memo(function Ruler({
  pxPerSecond,
  viewLeft,
  viewWidth,
  length,
}: {
  pxPerSecond: number
  viewLeft: number
  viewWidth: number
  length: number
}) {
  const scale = rulerScale(pxPerSecond)
  const { step } = scale
  const first = Math.max(0, Math.floor((viewLeft - TIMELINE_ORIGIN) / pxPerSecond / step) - 1)
  const last = Math.ceil((viewLeft + viewWidth) / pxPerSecond / step) + 1
  const labels = []
  for (let index = first; index <= last; index++) {
    const time = index * step
    labels.push(
      // Labels sit above, ticks hang below: neither ever crosses the other.
      <span
        key={index}
        className={cn(
          "absolute top-[7px] font-mono text-2xs leading-none whitespace-nowrap",
          time > length + EPSILON ? "text-muted-foreground/45" : "text-muted-foreground"
        )}
        style={{ left: time * pxPerSecond }}
      >
        {rulerLabel(time, step)}
      </span>
    )
  }
  return (
    <>
      {labels}
      {rulerTicks(scale, first * step, last * step).map((tick) => {
        const x = tick.time * pxPerSecond
        return (
          <div
            key={tick.index}
            className="ruler-tick"
            data-tier={tick.tier}
            style={{ left: x, "--x": x } as CSSProperties}
          />
        )
      })}
    </>
  )
})

/** The playhead: a seal-red bar with a stamp-shaped head in the ruler. */
function Playhead({ height }: { height: number }) {
  const playhead = useEditor((state) => state.playhead)
  const pxPerSecond = useEditor((state) => state.pxPerSecond)
  return (
    <div
      data-testid="playhead"
      className="pointer-events-none absolute top-0 z-[25] w-0"
      style={{ left: TIMELINE_ORIGIN + playhead * pxPerSecond, height }}
    >
      <div className="absolute top-[8px] bottom-0 -left-px w-0.5 rounded-full bg-seal" />
    </div>
  )
}

function PlayheadHead() {
  const playhead = useEditor((state) => state.playhead)
  const pxPerSecond = useEditor((state) => state.pxPerSecond)
  return (
    <div
      className="pointer-events-none absolute top-[4px] z-[2] h-[17px] w-[13px] -translate-x-1/2 rounded-[5px] bg-seal shadow-[0_1px_2px_rgb(0_0_0/0.25)]"
      style={{ left: playhead * pxPerSecond }}
      aria-hidden
    />
  )
}

/** The ghost of the playhead in the ruler, with the time a click there would go to. */
function GhostHead({ viewRight }: { viewRight: number }) {
  const time = useHover((state) => state.time)
  const pxPerSecond = useEditor((state) => state.pxPerSecond)
  if (time === null) return null
  const x = time * pxPerSecond
  // The label flips to the other side before it would run off the edge.
  const flip = x + 76 > viewRight
  return (
    <div className="pointer-events-none absolute top-[4px] z-[1] h-[17px]" style={{ left: x }} data-testid="ghost-playhead">
      <div className="absolute inset-y-0 w-[13px] -translate-x-1/2 rounded-[5px] bg-foreground/25" />
      <div
        className={cn(
          "absolute inset-y-0 flex items-center rounded-[5px] bg-foreground px-1.5 font-mono text-2xs leading-none whitespace-nowrap text-background",
          flip ? "right-[10px]" : "left-[10px]"
        )}
      >
        {timecode(time)}
      </div>
    </div>
  )
}

function GhostLine({ height }: { height: number }) {
  const time = useHover((state) => state.time)
  const pxPerSecond = useEditor((state) => state.pxPerSecond)
  if (time === null) return null
  return (
    <div
      className="pointer-events-none absolute top-0 z-[24] w-0"
      style={{ left: TIMELINE_ORIGIN + time * pxPerSecond, height }}
    >
      <div className="absolute top-[21px] bottom-0 -left-px w-0.5 rounded-full bg-foreground/20" />
    </div>
  )
}

export function Timeline({
  open,
  width,
}: {
  /** The editor is open, rather than on its way out. */
  open: boolean
  /** How wide the timeline's panel is, or will be once it has finished opening. */
  width: number
}) {
  const composition = useApp((state) => state.project!.composition)
  const media = useApp((state) => state.project!.media)
  const snapping = useApp((state) => state.settings.snapping)
  const pxPerSecond = useEditor((state) => state.pxPerSecond)
  const selection = useEditor((state) => state.selection)

  const frame = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const isOpen = useRef(open)
  isOpen.current = open
  const gesture = useRef<Gesture | null>(null)
  const anchor = useRef<{ time: number; x: number } | null>(null)
  const previousZoom = useRef(pxPerSecond)
  const placed = useRef(false)
  /** The ruler's ticks, which lean towards the pointer. */
  const ticks = useRef<HTMLDivElement>(null)
  const leaning = useRef(false)
  const [view, setView] = useState({ left: 0, width: 0 })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [guide, setGuide] = useState<number | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const [marquee, setMarquee] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  /** The clip edge being dragged, for as long as it is held. */
  const [trimming, setTrimming] = useState<{ key: string; edge: "start" | "end" } | null>(null)

  const fps = composition.root?.fps || 30
  const latest = useRef({ composition, pxPerSecond, snapping, fps })
  latest.current = { composition, pxPerSecond, snapping, fps }

  const selected = useMemo(() => new Set(selection), [selection])

  let highestTrack = composition.maxTrack
  let furthest = composition.duration
  if (draft) {
    for (const item of draft.values()) {
      highestTrack = Math.max(highestTrack, item.track)
      furthest = Math.max(furthest, item.start + item.duration)
    }
  }
  if (ghost) {
    highestTrack = Math.max(highestTrack, ghost.track)
    furthest = Math.max(furthest, ghost.start + ghost.duration)
  }
  const rows = Math.max(3, highestTrack + 2)
  const contentWidth = Math.max(view.width - TIMELINE_ORIGIN, furthest * pxPerSecond + TAIL_PIXELS)
  const lanesHeight = rows * TRACK_HEIGHT
  const totalHeight = RULER_HEIGHT + lanesHeight

  const timeAt = useCallback((clientX: number): number => {
    const node = scroller.current
    if (!node) return 0
    const rect = node.getBoundingClientRect()
    return (clientX - rect.left + node.scrollLeft - TIMELINE_ORIGIN) / latest.current.pxPerSecond
  }, [])

  const trackAt = useCallback((clientY: number): number => {
    const node = scroller.current
    if (!node) return 0
    const rect = node.getBoundingClientRect()
    return Math.max(0, Math.floor((clientY - rect.top + node.scrollTop - RULER_HEIGHT) / TRACK_HEIGHT))
  }, [])

  /**
   * Leans the ruler's ticks towards the pointer, or lets them settle when
   * there is none. It only says where the pointer stands; each tick works out
   * its own height from that, so nothing here is drawn again as it moves.
   */
  const lean = useCallback(
    (clientX: number | null): void => {
      const node = ticks.current
      if (!node) return
      if (clientX === null) {
        if (leaning.current) node.removeAttribute("data-leaning")
        leaning.current = false
        return
      }
      // It keeps to the composition, as the ghost and the playhead it follows do.
      const at = clamp(timeAt(clientX), 0, latest.current.composition.duration)
      node.style.setProperty("--lean-at", at.toFixed(4))
      if (!leaning.current) node.setAttribute("data-leaning", "")
      leaning.current = true
    },
    [timeAt]
  )

  /* ---------------------------------------------------------------- */
  /* Scrolling and zoom                                                 */
  /* ---------------------------------------------------------------- */

  useLayoutEffect(() => {
    const node = scroller.current
    if (!node) return
    let raf = 0
    const read = (): void => {
      raf = 0
      setView((current) =>
        current.left === node.scrollLeft && current.width === node.clientWidth
          ? current
          : { left: node.scrollLeft, width: node.clientWidth }
      )
      if (useEditor.getState().viewportWidth !== node.clientWidth) {
        useEditor.setState({ viewportWidth: node.clientWidth })
      }
      // Kept for the next time the editor opens. Not while it closes: the panel is shrinking then.
      if (isOpen.current && placed.current && useEditor.getState().timelineScroll !== node.scrollLeft) {
        useEditor.setState({ timelineScroll: node.scrollLeft })
      }
    }
    const schedule = (): void => {
      if (!raf) raf = requestAnimationFrame(read)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(node)
    // What was under the pointer has scrolled away from it. A scrub's lean stays: it is with the playhead.
    const forget = (): void => {
      useHover.setState({ time: null })
      if (gesture.current?.kind !== "scrub") lean(null)
    }
    node.addEventListener("scroll", schedule, { passive: true })
    node.addEventListener("scroll", forget, { passive: true })
    read()
    return () => {
      observer.disconnect()
      node.removeEventListener("scroll", schedule)
      node.removeEventListener("scroll", forget)
      forget()
      cancelAnimationFrame(raf)
    }
  }, [lean])

  // The editor opens on the whole composition, or where the person left it if
  // they had set their own scale. The panel may still be growing into place, so
  // this fits the width it is going to have rather than the one it has now.
  useLayoutEffect(() => {
    const node = scroller.current
    if (placed.current || !open || !node) return
    const editor = useEditor.getState()
    if (editor.fit) {
      if (composition.duration <= 0) return
      const inset = (frame.current?.clientWidth ?? node.clientWidth) - node.clientWidth
      editor.zoomFit(width - inset)
    } else {
      node.scrollLeft = editor.timelineScroll
    }
    placed.current = true
  }, [open, width, composition.duration])

  // Pinch, or scroll with Command held, zooms around the pointer.
  useEffect(() => {
    const node = scroller.current
    if (!node) return
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = node.getBoundingClientRect()
      anchor.current = { time: Math.max(0, timeAt(event.clientX)), x: event.clientX - rect.left }
      useEditor.getState().zoomBy(Math.exp(-event.deltaY * 0.01))
    }
    node.addEventListener("wheel", onWheel, { passive: false })
    return () => node.removeEventListener("wheel", onWheel)
  }, [timeAt])

  // Whatever the zoom was anchored on stays under the same pixel.
  useLayoutEffect(() => {
    const node = scroller.current
    const before = previousZoom.current
    previousZoom.current = pxPerSecond
    if (!node || before === pxPerSecond) return
    let target = anchor.current
    anchor.current = null
    // A fitted timeline starts at the start.
    if (useEditor.getState().fit) target = { time: 0, x: TIMELINE_ORIGIN }
    if (!target) {
      const playhead = useEditor.getState().playhead
      const playheadX = TIMELINE_ORIGIN + playhead * before - node.scrollLeft
      const visible = playheadX >= 0 && playheadX <= node.clientWidth
      const x = visible ? playheadX : node.clientWidth / 2
      target = { time: Math.max(0, (node.scrollLeft + x - TIMELINE_ORIGIN) / before), x }
    }
    node.scrollLeft = Math.max(0, TIMELINE_ORIGIN + target.time * pxPerSecond - target.x)
  }, [pxPerSecond])

  // The playhead never wanders out of sight on its own.
  useEffect(
    () =>
      useEditor.subscribe((state, previous) => {
        const node = scroller.current
        if (!node || gesture.current || state.playhead === previous.playhead) return
        const x = TIMELINE_ORIGIN + state.playhead * state.pxPerSecond
        const leftEdge = node.scrollLeft
        const rightEdge = node.scrollLeft + node.clientWidth - 24
        if (x > rightEdge) node.scrollLeft = state.playing ? x - TIMELINE_ORIGIN - 24 : x - node.clientWidth + 80
        else if (x < leftEdge) node.scrollLeft = Math.max(0, x - TIMELINE_ORIGIN - 80)
      }),
    []
  )

  /* ---------------------------------------------------------------- */
  /* Pointer gestures                                                   */
  /* ---------------------------------------------------------------- */

  const snapNudge = useCallback((points: number[], ignore: ReadonlySet<string>, bypass: boolean) => {
    const current = latest.current
    if (current.snapping === bypass) return { adjust: 0, target: null as number | null }
    const targets = snapTargets(current.composition, ignore, [useEditor.getState().playhead])
    return snap(points, targets, SNAP_PIXELS / current.pxPerSecond)
  }, [])

  /** Where the playhead goes for a pointer in the ruler: on a frame, drawn to a nearby clip edge. */
  const scrubTime = useCallback(
    (clientX: number, bypass: boolean): number => {
      const current = latest.current
      let time = timeAt(clientX)
      if (current.snapping !== bypass) {
        const targets = snapTargets(current.composition, new Set())
        time += snap([time], targets, PLAYHEAD_SNAP_PIXELS / current.pxPerSecond).adjust
      }
      const end = current.composition.duration
      return Math.min(end, Math.max(0, Math.round(time * current.fps) / current.fps))
    },
    [timeAt]
  )

  // Window listeners are added and removed by reference, so they have to be
  // the same functions on every render; they forward to the current handlers.
  const handlers = useRef({
    move: (_event: PointerEvent): void => {},
    up: (_event: PointerEvent): void => {},
    cancel: (): void => {},
    key: (_event: KeyboardEvent): void => {},
  })
  const listeners = useRef({
    move: (event: PointerEvent) => handlers.current.move(event),
    up: (event: PointerEvent) => handlers.current.up(event),
    cancel: () => handlers.current.cancel(),
    key: (event: KeyboardEvent) => handlers.current.key(event),
  }).current

  const endGesture = useCallback(() => {
    gesture.current = null
    setGuide(null)
    setTrimming(null)
    window.removeEventListener("pointermove", listeners.move)
    window.removeEventListener("pointerup", listeners.up)
    window.removeEventListener("pointercancel", listeners.cancel)
    window.removeEventListener("keydown", listeners.key, true)
  }, [listeners])

  const beginGesture = useCallback(
    (next: Gesture): void => {
      gesture.current = next
      window.addEventListener("pointermove", listeners.move)
      window.addEventListener("pointerup", listeners.up)
      window.addEventListener("pointercancel", listeners.cancel)
      window.addEventListener("keydown", listeners.key, true)
    },
    [listeners]
  )

  function edgeScroll(clientX: number): void {
    const node = scroller.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    if (clientX > rect.right - 28) node.scrollLeft += 14
    else if (clientX < rect.left + 28) node.scrollLeft -= 14
  }

  function onPointerMove(event: PointerEvent): void {
    const current = gesture.current
    if (!current) return
    const { composition: comp, fps: rate } = latest.current
    const bypass = event.altKey

    if (current.kind === "scrub") {
      edgeScroll(event.clientX)
      useEditor.getState().seek(scrubTime(event.clientX, bypass), "drag")
      lean(event.clientX)
      return
    }

    if (current.kind === "marquee") {
      const node = scroller.current
      if (!node) return
      if (!current.started) {
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < DRAG_THRESHOLD) return
        current.started = true
      }
      edgeScroll(event.clientX)
      const rect = node.getBoundingClientRect()
      const px = latest.current.pxPerSecond
      const fromX = TIMELINE_ORIGIN + current.time * px
      const toX = Math.max(0, event.clientX - rect.left + node.scrollLeft)
      const toY = Math.max(RULER_HEIGHT, event.clientY - rect.top + node.scrollTop)
      const box = {
        left: Math.min(fromX, toX),
        top: Math.min(current.top, toY),
        width: Math.abs(toX - fromX),
        height: Math.abs(toY - current.top),
      }
      setMarquee(box)
      // Everything the box touches, not only what it surrounds.
      const touched = comp.clips
        .filter((clip) => {
          const left = TIMELINE_ORIGIN + clip.start * px
          const top = RULER_HEIGHT + clip.track * TRACK_HEIGHT
          return (
            left < box.left + box.width &&
            left + Math.max(3, clip.duration * px) > box.left &&
            top < box.top + box.height &&
            top + CLIP_HEIGHT > box.top
          )
        })
        .map((clip) => clip.key)
      useEditor.getState().select([...new Set([...current.base, ...touched])])
      return
    }

    if (current.kind === "move") {
      if (!current.started) {
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < DRAG_THRESHOLD) return
        current.started = true
      }
      edgeScroll(event.clientX)
      const moving = comp.clips.filter((clip) => current.keys.has(clip.key))
      if (moving.length === 0) return
      let deltaSeconds = timeAt(event.clientX) - current.time
      const deltaTracks = Math.round((event.clientY - current.y) / TRACK_HEIGHT)
      const nudge = snapNudge(
        moving.flatMap((clip) => [clip.start + deltaSeconds, clip.end + deltaSeconds]),
        current.keys,
        bypass
      )
      deltaSeconds += nudge.adjust
      const result = resolveMove({ clips: comp.clips, moving: current.keys, deltaSeconds, deltaTracks, fps: rate })
      const next: Draft = new Map()
      for (const placement of result.placements) {
        const clip = moving.find((item) => item.key === placement.key)
        if (!clip) continue
        next.set(clip.key, {
          start: placement.start,
          duration: clip.duration,
          track: placement.track,
          mediaStart: clip.mediaStart,
        })
      }
      current.draft = result.moved ? next : null
      setDraft(next)
      setGuide(result.moved ? nudge.target : null)
      return
    }

    const clip = comp.clips.find((item) => item.key === current.clip.key)
    if (!clip) return
    edgeScroll(event.clientX)
    // The edge keeps its distance from the pointer, so grabbing a handle never makes it jump.
    let time = timeAt(event.clientX) - current.offset
    const nudge = snapNudge([time], new Set([clip.key]), bypass)
    time += nudge.adjust
    const result =
      current.edge === "start" ? trimStart(comp.clips, clip, time, rate) : trimEnd(comp.clips, clip, time, rate)
    const next: Draft = new Map([[clip.key, { ...result, track: clip.track }]])
    const changed =
      Math.abs(result.start - clip.start) > EPSILON || Math.abs(result.duration - clip.duration) > EPSILON
    current.draft = changed ? next : null
    setDraft(next)
    const edge = current.edge === "start" ? result.start : result.start + result.duration
    setGuide(nudge.target !== null && Math.abs(edge - nudge.target) < EPSILON * 2 ? nudge.target : null)
  }

  function onPointerUp(event: PointerEvent): void {
    const current = gesture.current
    endGesture()
    if (!current) return
    const editor = useEditor.getState()

    if (current.kind === "scrub") {
      editor.seek(scrubTime(event.clientX, event.altKey), "commit")
      // Let go over the ruler, it goes on leaning; anywhere else it settles.
      lean(overRuler(event.clientX, event.clientY) ? event.clientX : null)
      return
    }

    if (current.kind === "marquee") {
      // The selection followed the box as it was drawn; a plain click already cleared it.
      setMarquee(null)
      return
    }

    if (current.kind === "move" && !current.started) {
      // A click, not a drag.
      if (current.additive) {
        if (current.wasSelected) editor.toggleSelect(current.clip.key)
      } else {
        editor.select([current.clip.key])
      }
      return
    }

    const finished = current.draft
    if (!finished) {
      setDraft(null)
      return
    }
    const clips = latest.current.composition.clips
    const ops: EditOp[] = []
    for (const [key, item] of finished) {
      const clip = clips.find((candidate) => candidate.key === key)
      if (!clip || !clip.editable) continue
      const op: EditOp = { type: "set", id: clip.id }
      if (Math.abs(item.start - clip.start) > EPSILON) op.start = item.start
      if (item.track !== clip.track) op.track = item.track
      if (current.kind === "trim") {
        if (Math.abs(item.duration - clip.duration) > EPSILON) op.duration = item.duration
        if (Math.abs(item.mediaStart - clip.mediaStart) > EPSILON) op.mediaStart = item.mediaStart
      }
      if (Object.keys(op).length > 2) ops.push(op)
    }
    const label =
      current.kind === "trim" ? "Trim clip" : ops.length === 1 ? "Move clip" : `Move ${ops.length} clips`
    // The draft stays on screen until the file has caught up, so nothing jumps back.
    void applyOps(ops, label).finally(() => setDraft(null))
  }

  function abandon(): Gesture | null {
    const current = gesture.current
    endGesture()
    setDraft(null)
    setMarquee(null)
    lean(null)
    if (current?.kind === "marquee") useEditor.getState().select(current.base)
    return current
  }

  function onPointerCancel(): void {
    abandon()
  }

  function onGestureKey(event: KeyboardEvent): void {
    if (event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    if (abandon()?.kind === "scrub") useEditor.getState().seek(useEditor.getState().playhead, "commit")
  }

  handlers.current = { move: onPointerMove, up: onPointerUp, cancel: onPointerCancel, key: onGestureKey }

  useEffect(() => endGesture, [endGesture])

  const onClipPointerDown = useCallback(
    (event: React.PointerEvent, clip: Clip, zone: "body" | "start" | "end") => {
      if (event.button !== 0) return
      event.stopPropagation()
      const editor = useEditor.getState()
      const additive = event.shiftKey || event.metaKey
      const wasSelected = editor.selection.includes(clip.key)

      if (zone !== "body" && clip.editable) {
        if (!wasSelected) editor.select([clip.key])
        const edge = zone === "start" ? clip.start : clip.end
        beginGesture({ kind: "trim", edge: zone, clip, offset: timeAt(event.clientX) - edge, draft: null })
        setTrimming({ key: clip.key, edge: zone })
        return
      }
      if (!wasSelected) editor.select(additive ? [...editor.selection, clip.key] : [clip.key])
      // Clicking a clip is asking about it; adding one from the media list is not.
      useEditor.setState({ side: "inspector" })
      const editable = new Set(
        latest.current.composition.clips.filter((item) => item.editable).map((item) => item.key)
      )
      const keys = new Set(useEditor.getState().selection.filter((key) => editable.has(key)))
      beginGesture({
        kind: "move",
        x: event.clientX,
        y: event.clientY,
        time: timeAt(event.clientX),
        clip,
        keys,
        started: false,
        additive,
        wasSelected,
        draft: null,
      })
    },
    [timeAt, beginGesture]
  )

  const onClipContextMenu = useCallback((clip: Clip) => {
    const editor = useEditor.getState()
    if (!editor.selection.includes(clip.key)) editor.select([clip.key])
  }, [])

  function onBackgroundPointerDown(event: React.PointerEvent): void {
    if (event.button !== 0) return
    const node = scroller.current
    if (!node) return
    // Clicks on the scrollbars are not clicks on the timeline.
    const rect = node.getBoundingClientRect()
    if (event.clientX > rect.left + node.clientWidth || event.clientY > rect.top + node.clientHeight) return
    const editor = useEditor.getState()
    useHover.setState({ time: null })
    if (event.clientY <= rect.top + RULER_HEIGHT) {
      // The ruler is where the playhead is moved.
      editor.seek(scrubTime(event.clientX, event.altKey), "drag")
      beginGesture({ kind: "scrub" })
      lean(event.clientX)
      return
    }
    // Anywhere else is about clips: a click lets go of them, a drag draws a box around some.
    const additive = event.shiftKey || event.metaKey
    if (!additive) editor.select([])
    beginGesture({
      kind: "marquee",
      x: event.clientX,
      y: event.clientY,
      time: timeAt(event.clientX),
      top: event.clientY - rect.top + node.scrollTop,
      base: additive ? editor.selection : [],
      started: false,
    })
  }

  function overRuler(clientX: number, clientY: number): boolean {
    const node = scroller.current
    if (!node) return false
    const rect = node.getBoundingClientRect()
    return (
      clientY >= rect.top &&
      clientY <= rect.top + RULER_HEIGHT &&
      clientX >= rect.left &&
      clientX <= rect.left + node.clientWidth
    )
  }

  function onHover(event: React.PointerEvent): void {
    const over = event.buttons === 0 && !gesture.current && overRuler(event.clientX, event.clientY)
    const time = over ? scrubTime(event.clientX, event.altKey) : null
    if (useHover.getState().time !== time) useHover.setState({ time })
    // A scrub leans the ruler itself, wherever the pointer has got to.
    if (gesture.current?.kind !== "scrub") lean(over ? event.clientX : null)
  }

  function onLeave(): void {
    useHover.setState({ time: null })
    if (gesture.current?.kind !== "scrub") lean(null)
  }

  /* ---------------------------------------------------------------- */
  /* Dropping media                                                     */
  /* ---------------------------------------------------------------- */

  function placeAt(event: React.DragEvent, seconds: number): { start: number; track: number } {
    const { composition: comp, fps: rate } = latest.current
    let start = Math.max(0, timeAt(event.clientX))
    start += snapNudge([start, start + seconds], new Set(), event.altKey).adjust
    const track = trackAt(event.clientY)
    return { start: nearestFreeStart(comp.clips, track, quantize(Math.max(0, start), rate), seconds, new Set()), track }
  }

  function onDragOver(event: React.DragEvent): void {
    const asset = event.dataTransfer.types.includes(ASSET_MIME) ? draggedAsset() : null
    const files = event.dataTransfer.types.includes("Files")
    if (!asset && !files) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = "copy"
    if (!asset) return
    const seconds = clipSeconds(asset)
    const place = placeAt(event, seconds)
    setGhost((current) =>
      current && current.start === place.start && current.track === place.track
        ? current
        : { ...place, duration: seconds, kind: asset.kind }
    )
  }

  async function onDrop(event: React.DragEvent): Promise<void> {
    const asset = event.dataTransfer.types.includes(ASSET_MIME) ? draggedAsset() : null
    const files = [...event.dataTransfer.files]
    if (!asset && files.length === 0) return
    event.preventDefault()
    event.stopPropagation()
    setGhost(null)
    if (asset) {
      const place = placeAt(event, clipSeconds(asset))
      await addClip(asset.path, place.start, place.track)
      return
    }
    // Files from Finder are copied into the project first, then laid end to end.
    const first = placeAt(event, 0.001)
    const paths = files.map((file) => api.pathForFile(file)).filter(Boolean)
    const imported = await importMedia(paths)
    let start = first.start
    for (const item of imported) {
      if (!item.readable) continue
      if (await addClip(item.path, start, first.track)) start += clipSeconds(item)
    }
  }

  // While an edge is dragged, the preview shows the frame it now lands on.
  const trimmed = trimming ? draft?.get(trimming.key) : undefined
  const trimClip = trimming ? composition.clips.find((clip) => clip.key === trimming.key) : undefined
  const trimEdge = trimming?.edge
  const heldStart = trimmed?.start
  const heldLength = trimmed?.duration
  const heldMediaStart = trimmed?.mediaStart
  useEffect(() => {
    if (!trimClip || !trimEdge || heldStart === undefined || heldLength === undefined) {
      useTrim.setState({ trim: null })
      return
    }
    useTrim.setState({
      trim: {
        clip: trimClip,
        edge: trimEdge,
        start: heldStart,
        length: heldLength,
        mediaStart: heldMediaStart ?? trimClip.mediaStart,
      },
    })
  }, [trimClip, trimEdge, heldStart, heldLength, heldMediaStart])
  useEffect(() => () => useTrim.setState({ trim: null }), [])

  const empty = composition.clips.length === 0
  const hasSelection = selection.length > 0

  return (
    <div ref={frame} className="flex min-h-0 flex-1 flex-col" data-testid="timeline">
      <TimelineToolbar />
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <div
              ref={scroller}
              data-testid="timeline-scroller"
              className="relative min-h-0 flex-1 overflow-auto overscroll-none outline-none"
              onPointerDown={onBackgroundPointerDown}
              onPointerMove={onHover}
              onPointerLeave={onLeave}
              onDragOver={onDragOver}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setGhost(null)
              }}
              onDrop={(event) => void onDrop(event)}
            />
          }
        >
          <div
            className="relative"
            style={{ width: TIMELINE_ORIGIN + contentWidth, height: totalHeight, minHeight: "100%" }}
          >
            {/* Ruler */}
            <div
              className="sticky top-0 z-30 cursor-default overflow-hidden bg-card"
              style={{ height: RULER_HEIGHT }}
              data-testid="ruler"
            >
              <div
                ref={ticks}
                className="ruler-ticks absolute inset-y-0"
                style={{ left: TIMELINE_ORIGIN, "--pps": pxPerSecond } as CSSProperties}
                data-testid="ruler-ticks"
              >
                <Ruler
                  pxPerSecond={pxPerSecond}
                  viewLeft={view.left}
                  viewWidth={view.width}
                  length={composition.duration}
                />
                <GhostHead viewRight={view.left + view.width - TIMELINE_ORIGIN} />
                <PlayheadHead />
              </div>
            </div>

            {/* Lanes. Each is a band; the darker stretch is what the export will include. */}
            {Array.from({ length: rows }, (_, track) => (
              <div
                key={track}
                className="absolute rounded-[10px] bg-foreground/[0.025]"
                style={{
                  left: TIMELINE_ORIGIN,
                  top: RULER_HEIGHT + track * TRACK_HEIGHT,
                  width: contentWidth - LANE_END,
                  height: LANE_HEIGHT,
                }}
              >
                <div
                  className="h-full rounded-[10px] bg-foreground/[0.04]"
                  style={{ width: Math.min(composition.duration * pxPerSecond, contentWidth - LANE_END) }}
                />
              </div>
            ))}

            {/* Clips */}
            <div className="absolute" style={{ left: TIMELINE_ORIGIN, top: RULER_HEIGHT }}>
              {composition.clips.map((clip) => (
                <ClipView
                  key={clip.key}
                  clip={clip}
                  geometry={draft?.get(clip.key) ?? clip}
                  pxPerSecond={pxPerSecond}
                  selected={selected.has(clip.key)}
                  active={draft?.has(clip.key) ?? false}
                  asset={assetForSrc(clip.src, media)}
                  onPointerDown={onClipPointerDown}
                  onContextMenu={onClipContextMenu}
                />
              ))}
              {ghost && (
                <div
                  className="pointer-events-none absolute rounded-[10px] bg-foreground/20"
                  style={{
                    left: ghost.start * pxPerSecond,
                    top: ghost.track * TRACK_HEIGHT,
                    width: Math.max(3, ghost.duration * pxPerSecond),
                    height: CLIP_HEIGHT,
                  }}
                />
              )}
            </div>

            {guide !== null && (
              <div
                className="pointer-events-none absolute z-[24] w-px rounded-full bg-foreground/70"
                style={{ left: TIMELINE_ORIGIN + guide * pxPerSecond, top: RULER_HEIGHT, bottom: 0 }}
              />
            )}

            {marquee && (
              <div
                data-testid="marquee"
                className="pointer-events-none absolute z-[26] rounded-md bg-foreground/[0.07] ring-1 ring-foreground/25"
                style={marquee}
              />
            )}

            <GhostLine height={Math.max(totalHeight, 0)} />
            <Playhead height={Math.max(totalHeight, 0)} />

            {empty && !ghost && (
              <div
                className="pointer-events-none sticky left-0 flex items-center justify-center px-6 text-center text-sm text-muted-foreground"
                style={{ width: view.width || "100%", height: lanesHeight, marginTop: 0 }}
              >
                <p className="max-w-sm">
                  Nothing on the timeline yet. Drop media here, or tell Chop what to make and it will build the
                  timeline for you.
                </p>
              </div>
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-56">
          <ContextMenuItem onClick={() => void splitAtPlayhead()}>
            Split at playhead
            <ContextMenuShortcut>S</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled={!hasSelection} onClick={() => void duplicateSelection()}>
            Duplicate
            <ContextMenuShortcut>⌘D</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled={!hasSelection} onClick={() => void deleteSelection()}>
            Delete
            <ContextMenuShortcut>⌫</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem disabled={!hasSelection} onClick={() => void restackSelection("front")}>
            Bring to front
            <ContextMenuShortcut>⇧⌘]</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled={!hasSelection} onClick={() => void restackSelection("back")}>
            Send to back
            <ContextMenuShortcut>⇧⌘[</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem disabled={!hasSelection} onClick={() => useChat.getState().focus()}>
            {selection.length > 1 ? "Ask Chop about these clips" : "Ask Chop about this clip"}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => useEditor.getState().zoomFit()}>
            Zoom to fit
            <ContextMenuShortcut>⌘0</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </div>
  )
}
