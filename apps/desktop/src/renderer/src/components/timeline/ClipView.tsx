import { memo, useEffect, useRef } from "react"
import { LockIcon } from "@hugeicons/core-free-icons"

import type { Clip } from "@workspace/composition"
import { cn } from "@workspace/ui/lib/utils"

import type { Filmstrip, MediaAsset, Waveform } from "@shared/types"

import { useFilmstrip, useWaveform } from "@/lib/media"

import { Icon } from "../ui"

/** A lane is a band the height of a clip. Lanes are set apart by a gap, not a rule. */
export const LANE_HEIGHT = 48
export const LANE_GAP = 6
/** The distance from the top of one lane to the top of the next. */
export const TRACK_HEIGHT = LANE_HEIGHT + LANE_GAP
export const CLIP_HEIGHT = LANE_HEIGHT
/**
 * A clip is drawn this much short of its true edges, so two that meet in time
 * stay two shapes with a sliver of lane between them.
 */
export const CLIP_INSET = 1

export const FILL: Record<Clip["kind"], string> = {
  video: "bg-pigment-video",
  audio: "bg-pigment-audio",
  image: "bg-pigment-image",
  text: "bg-pigment-text",
  composition: "bg-pigment-other",
  element: "bg-pigment-other",
}

const KIND_NAME: Record<Clip["kind"], string> = {
  video: "Video",
  audio: "Audio",
  image: "Image",
  text: "Text",
  composition: "Scene",
  element: "Element",
}

export function kindName(kind: Clip["kind"]): string {
  return KIND_NAME[kind]
}

interface Geometry {
  start: number
  duration: number
  track: number
  mediaStart: number
}

function WaveformCanvas({
  waveform,
  from,
  span,
  width,
  height,
}: {
  waveform: Waveform
  /** Seconds into the source at the clip's left edge. */
  from: number
  /** Seconds of source the clip covers. */
  span: number
  width: number
  height: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  // A canvas wider than this is stretched instead; no screen shows the difference.
  const drawn = Math.max(1, Math.min(Math.round(width), 3000))

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ratio = window.devicePixelRatio || 1
    canvas.width = drawn * ratio
    canvas.height = height * ratio
    const context = canvas.getContext("2d")
    if (!context) return
    context.scale(ratio, ratio)
    context.clearRect(0, 0, drawn, height)
    context.fillStyle = "rgb(255 255 255 / 0.62)"
    const middle = height / 2
    for (let x = 0; x < drawn; x++) {
      const a = Math.floor((from + (x / drawn) * span) * waveform.rate)
      const b = Math.max(a + 1, Math.floor((from + ((x + 1) / drawn) * span) * waveform.rate))
      let peak = 0
      for (let i = a; i < b && i < waveform.peaks.length; i++) peak = Math.max(peak, waveform.peaks[i] ?? 0)
      const bar = Math.max(1, (peak / 255) * (height - 4))
      context.fillRect(x, middle - bar / 2, 1, bar)
    }
  }, [waveform, from, span, drawn, height])

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
}

function FilmstripTiles({
  filmstrip,
  from,
  span,
  width,
  height,
}: {
  filmstrip: Filmstrip
  from: number
  span: number
  width: number
  height: number
}) {
  const tileWidth = (filmstrip.tileWidth / filmstrip.tileHeight) * height
  const slots = Math.min(400, Math.max(1, Math.ceil(width / tileWidth)))
  const tiles = []
  for (let slot = 0; slot < slots; slot++) {
    // Each slot shows the frame at its own left edge.
    const time = from + ((slot * tileWidth) / width) * span
    const index = Math.min(filmstrip.count - 1, Math.max(0, Math.floor(time / filmstrip.interval)))
    tiles.push(
      <div
        key={slot}
        className="absolute top-0 h-full"
        style={{
          left: slot * tileWidth,
          width: tileWidth + 0.5,
          backgroundImage: `url("${filmstrip.url}")`,
          backgroundSize: `${filmstrip.count * tileWidth}px ${height}px`,
          backgroundPosition: `${-index * tileWidth}px 0`,
        }}
      />
    )
  }
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-80" data-testid="filmstrip" aria-hidden>
      {tiles}
    </div>
  )
}

export interface ClipViewProps {
  clip: Clip
  geometry: Geometry
  pxPerSecond: number
  selected: boolean
  /** True while this clip is being dragged or trimmed. */
  active: boolean
  asset: MediaAsset | null
  onPointerDown: (event: React.PointerEvent, clip: Clip, zone: "body" | "start" | "end") => void
  onContextMenu: (clip: Clip) => void
}

export const ClipView = memo(function ClipView({
  clip,
  geometry,
  pxPerSecond,
  selected,
  active,
  asset,
  onPointerDown,
  onContextMenu,
}: ClipViewProps) {
  const waveform = useWaveform(clip.kind === "audio" ? asset : null)
  const filmstrip = useFilmstrip(clip.kind === "video" ? asset : null)
  const width = Math.max(3, geometry.duration * pxPerSecond - CLIP_INSET * 2)
  const span = geometry.duration * clip.playbackRate
  const handles = clip.editable && width >= 22

  return (
    <div
      role="button"
      aria-label={`${KIND_NAME[clip.kind]} clip ${clip.label}`}
      aria-pressed={selected}
      data-testid="clip"
      data-clip={clip.key}
      data-selected={selected || undefined}
      onPointerDown={(event) => onPointerDown(event, clip, "body")}
      onContextMenu={() => onContextMenu(clip)}
      className={cn(
        "group/clip absolute overflow-hidden rounded-[10px] text-white outline-none",
        FILL[clip.kind],
        clip.nested && "opacity-75",
        !clip.editable && "opacity-70",
        // A selected clip lifts off the lane; its white frame is drawn over the content below.
        selected ? "z-[6] shadow-[0_0_0_1px_rgb(0_0_0/0.24),0_4px_12px_-2px_rgb(0_0_0/0.42)]" : "z-[5]",
        active && "z-[8] shadow-lg"
      )}
      style={{
        left: geometry.start * pxPerSecond + CLIP_INSET,
        top: geometry.track * TRACK_HEIGHT,
        width,
        height: CLIP_HEIGHT,
      }}
    >
      {!clip.editable && <div className="clip-hatch absolute inset-0" aria-hidden />}
      {filmstrip && (
        <FilmstripTiles filmstrip={filmstrip} from={geometry.mediaStart} span={span} width={width} height={CLIP_HEIGHT} />
      )}
      {waveform && (
        <WaveformCanvas waveform={waveform} from={geometry.mediaStart} span={span} width={width} height={CLIP_HEIGHT} />
      )}
      {filmstrip && <div className="absolute inset-x-0 top-0 h-6 bg-linear-to-b from-black/30 to-transparent" aria-hidden />}
      {width >= 26 && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 px-2.5 pt-[5px] text-xs leading-4 font-medium">
          {!clip.editable && <Icon icon={LockIcon} size={12} className="shrink-0" />}
          <span className="truncate drop-shadow-[0_1px_1px_rgb(0_0_0/0.35)]">{clip.label}</span>
        </div>
      )}
      {selected && (
        <div
          className="pointer-events-none absolute inset-0 rounded-[10px] shadow-[inset_0_0_0_2px_white,inset_0_0_0_3px_rgb(0_0_0/0.22)]"
          aria-hidden
        />
      )}
      {handles && (
        <>
          <div
            data-handle="start"
            onPointerDown={(event) => onPointerDown(event, clip, "start")}
            className="absolute inset-y-0 left-0 w-[9px] cursor-ew-resize"
          >
            <div
              className={cn(
                "absolute inset-y-[11px] left-[4px] w-[3px] rounded-full bg-white/90 opacity-0 group-hover/clip:opacity-100",
                (selected || active) && "opacity-100"
              )}
            />
          </div>
          <div
            data-handle="end"
            onPointerDown={(event) => onPointerDown(event, clip, "end")}
            className="absolute inset-y-0 right-0 w-[9px] cursor-ew-resize"
          >
            <div
              className={cn(
                "absolute inset-y-[11px] right-[4px] w-[3px] rounded-full bg-white/90 opacity-0 group-hover/clip:opacity-100",
                (selected || active) && "opacity-100"
              )}
            />
          </div>
        </>
      )}
    </div>
  )
})
