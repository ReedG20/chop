import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { DOODLES, type DoodleName } from "@/lib/ink/doodles"
import { corner, dash, scribble, trace, underline, type Sketch } from "@/lib/ink/paths"
import { press, type Pen, type PressOptions, type Strip } from "@/lib/ink/press"

/**
 * Things drawn by hand. Each is a sketch pressed into a strip of frames
 * (`lib/ink/press.ts`) and shown as a mask in the colour of the text around
 * it, so ink follows the theme like type does. A drawing that is `live`
 * steps through its frames a few times a second, the way a line boils in
 * hand-drawn animation; otherwise it holds still on one of them.
 */

/** Frames a second while a drawing boils. Low on purpose: it should look drawn, not rendered. */
const BOIL_FPS = 7
/** Frames a second while a line is being drawn on. */
const DRAW_FPS = 14

/** The line weight a doodle takes at a size, so small ones stay legible and large ones don't go spindly. */
function weightFor(size: number): number {
  return 0.75 + size * 0.052
}

/** The sketch as plain vector lines, for a machine with no WebGL to draw the textured ones. */
function Plain({ sketch, weight, scale }: { sketch: Sketch; weight: number; scale: number }) {
  return (
    <svg
      viewBox={`0 0 ${sketch.width} ${sketch.height}`}
      className="size-full overflow-visible"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {sketch.strokes.map((stroke, index) => (
        <polyline
          key={index}
          points={stroke.points.map((point) => `${point[0]},${point[1]}`).join(" ")}
          strokeWidth={(weight * (stroke.weight ?? 1)) / scale}
        />
      ))}
    </svg>
  )
}

/**
 * A pressed sketch on screen. It takes up the sketch's own box; the margin the
 * press leaves for stray marks hangs outside it.
 */
export function Ink({
  id,
  sketch,
  live = false,
  draw = false,
  className,
  style,
  ...options
}: {
  /** Names the drawing, so the same one is only pressed once. */
  id: string
  sketch: Sketch
  /** Boil: step through the finished frames, over and over. */
  live?: boolean
  /** Draw the line on when it first appears, where the strip has `reveal` frames of that. */
  draw?: boolean
  className?: string
  style?: CSSProperties
} & PressOptions) {
  const { pen, weight, scale = 1, frames, reveal, wobble, seed } = options
  const strip = useMemo<Strip | null>(
    () => press(id, sketch, { pen, weight, scale, frames, reveal, wobble, seed }),
    [id, sketch, pen, weight, scale, frames, reveal, wobble, seed]
  )
  const [drawn, setDrawn] = useState(false)
  const width = Math.round(sketch.width * scale)
  const height = Math.round(sketch.height * scale)

  if (!strip) {
    return (
      <span aria-hidden className={cn("inline-block shrink-0", className)} style={{ width, height, ...style }}>
        <Plain sketch={sketch} weight={weight ?? 1.5} scale={scale} />
      </span>
    )
  }

  const last = Math.max(1, strip.frames - 1)
  const finished = strip.frames - strip.reveal
  return (
    <span aria-hidden className={cn("relative inline-block shrink-0", className)} style={{ width, height, ...style }}>
      <span
        className="ink"
        data-live={(live && finished > 1) || undefined}
        data-reveal={(draw && !drawn && strip.reveal > 0) || undefined}
        // Drawn on once: after that the line is simply there, and can boil at once when asked to.
        onAnimationEnd={(event) => {
          if (event.animationName === "ink-reveal") setDrawn(true)
        }}
        style={
          {
            inset: -strip.margin,
            "--ink": `url("${strip.url}")`,
            "--ink-frames": strip.frames,
            "--ink-rest": `${(strip.reveal / last) * 100}%`,
            "--ink-loop-frames": Math.max(2, finished),
            "--ink-loop-time": `${Math.round((finished / BOIL_FPS) * 1000)}ms`,
            "--ink-reveal-frames": Math.max(2, strip.reveal),
            "--ink-reveal-to": `${((strip.reveal - 1) / last) * 100}%`,
            "--ink-reveal-time": `${Math.round((strip.reveal / DRAW_FPS) * 1000)}ms`,
          } as CSSProperties
        }
      />
    </span>
  )
}

/** One of Chop's doodles (`lib/ink/doodles.ts`), in the colour of the text around it. */
export function Doodle({
  name,
  size = 20,
  live = false,
  draw = false,
  pen = "charcoal",
  weight,
  seed = 1,
  className,
}: {
  name: DoodleName
  size?: number
  live?: boolean
  /** Draw it on when it appears, the way it was made. */
  draw?: boolean
  pen?: Pen
  weight?: number
  /** A different seed is a different hand's go at the same doodle. */
  seed?: number
  className?: string
}) {
  return (
    <Ink
      id={name}
      sketch={DOODLES[name]}
      live={live}
      draw={draw}
      pen={pen}
      weight={weight ?? weightFor(size)}
      scale={size / 100}
      frames={4}
      reveal={draw ? 5 : 0}
      wobble={Math.max(0.35, size * 0.02)}
      seed={seed}
      className={className}
    />
  )
}

/** True when the person has asked their Mac for less motion. */
function useStill(): boolean {
  const [still, setStill] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = (): void => setStill(query.matches)
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  return still
}

/** How many different scribbles there are to go through. */
const SCRIBBLES = 9

/**
 * What Chop's pen does while it thinks: a scribble that draws itself, boils
 * for a moment and gives way to the next one. `seed` picks where in the run
 * it starts, so two of them side by side are not in step.
 */
export function Scribbling({ size = 30, seed = 0, className }: { size?: number; seed?: number; className?: string }) {
  const [turn, setTurn] = useState(0)
  // With motion turned down there is one scribble, and it holds still.
  const still = useStill()
  useEffect(() => {
    if (still) return
    const timer = window.setInterval(() => setTurn((value) => value + 1), 1500)
    return () => window.clearInterval(timer)
  }, [still])
  const which = ((seed + turn) % SCRIBBLES) + 1
  const sketch = useMemo(() => scribble(which), [which])
  return (
    <Ink
      // Keyed, so each scribble starts from an empty page.
      key={which}
      id={`scribble-${which}`}
      sketch={sketch}
      live
      draw
      pen="charcoal"
      weight={weightFor(size) * 1.2}
      scale={size / 100}
      frames={3}
      reveal={6}
      wobble={Math.max(0.35, size * 0.02)}
      seed={which}
      className={className}
    />
  )
}

/** A scribble that holds still: the mark left where some thinking was done. */
export function Scribble({ size = 18, seed = 1, className }: { size?: number; seed?: number; className?: string }) {
  const which = (seed % SCRIBBLES) + 1
  const sketch = useMemo(() => scribble(which), [which])
  return (
    <Ink
      id={`scribble-${which}`}
      sketch={sketch}
      pen="charcoal"
      weight={weightFor(size) * 1.2}
      scale={size / 100}
      frames={3}
      reveal={6}
      wobble={Math.max(0.35, size * 0.02)}
      seed={which}
      className={className}
    />
  )
}

/** The size of an element's box, kept up to date. Null until it has been laid out. */
function useBox<T extends HTMLElement>(): [React.RefObject<T | null>, { width: number; height: number } | null] {
  const ref = useRef<T>(null)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const measure = (): void => {
      const width = Math.round(node.offsetWidth)
      const height = Math.round(node.offsetHeight)
      setBox((current) => (current && current.width === width && current.height === height ? current : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, box]
}

/** Words with a line dragged under them. */
export function Underlined({
  children,
  seed = 4,
  live = false,
  draw = false,
  weight = 1.6,
  className,
  lineClassName,
}: {
  children: ReactNode
  seed?: number
  live?: boolean
  /** Draw the line on when it appears. */
  draw?: boolean
  weight?: number
  className?: string
  lineClassName?: string
}) {
  const [ref, box] = useBox<HTMLSpanElement>()
  const width = box?.width ?? 0
  const sketch = useMemo(() => (width > 0 ? underline(width, 8, seed) : null), [width, seed])
  return (
    <span ref={ref} className={cn("relative inline-block", className)}>
      {children}
      {sketch && (
        <Ink
          id={`underline-${width}`}
          sketch={sketch}
          live={live}
          draw={draw}
          pen="charcoal"
          weight={weight}
          frames={3}
          reveal={draw ? 5 : 0}
          wobble={0.5}
          seed={seed}
          className={cn("pointer-events-none absolute left-0", lineClassName)}
          // Clear of the tails of g and y.
          style={{ top: "100%", marginTop: -1 }}
        />
      )}
    </span>
  )
}

/** A line drawn across the full width of whatever it is put in: a break in the page. */
export function Ruled({ seed = 7, weight = 1.3, className }: { seed?: number; weight?: number; className?: string }) {
  const [ref, box] = useBox<HTMLSpanElement>()
  // In steps, so a column that grows by a pixel does not have the line drawn again.
  const width = box ? Math.max(24, Math.round(box.width / 16) * 16) : 0
  const sketch = useMemo(() => (width > 0 ? underline(width, 8, seed) : null), [width, seed])
  return (
    <span ref={ref} aria-hidden className={cn("relative block h-2", className)}>
      {sketch && (
        <Ink
          id={`rule-${width}`}
          sketch={sketch}
          pen="charcoal"
          weight={weight}
          frames={1}
          wobble={0.5}
          seed={seed}
          className="absolute top-0 left-0"
        />
      )}
    </span>
  )
}

/** How many different hands there are at a list's dashes. */
const DASHES = 6

/** The dash a hand puts in front of each thing in a list. No two in a row are quite alike. */
export function Dash({ seed = 0, className }: { seed?: number; className?: string }) {
  const which = (Math.abs(seed) % DASHES) + 1
  const sketch = useMemo(() => dash(which), [which])
  return (
    <Ink
      id={`dash-${which}`}
      sketch={sketch}
      pen="charcoal"
      weight={1.7}
      frames={1}
      wobble={0.2}
      seed={which}
      className={className}
    />
  )
}

/**
 * Corners drawn round the place something is about to be put down, the way
 * photo corners hold a print. They fill the nearest positioned box and boil
 * while they are there, because they are only there while a drop is on its way.
 */
export function Corners({ size = 44, weight = 2.6, className }: { size?: number; weight?: number; className?: string }) {
  const sketch = useMemo(() => corner(size, 3), [size])
  const each = (rotate: number, place: string, phase: number) => (
    <Ink
      id={`corner-${size}`}
      sketch={sketch}
      live
      draw
      pen="charcoal"
      weight={weight}
      frames={3}
      reveal={4}
      wobble={0.8}
      seed={3}
      className={cn("absolute", place)}
      style={{ rotate: `${rotate}deg`, "--ink-phase": `${phase}ms` } as CSSProperties}
    />
  )
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0", className)}>
      {each(0, "top-0 left-0", 0)}
      {each(90, "top-0 right-0", -140)}
      {each(180, "right-0 bottom-0", -70)}
      {each(270, "bottom-0 left-0", -210)}
    </span>
  )
}

/**
 * A line drawn down the side of a list, from one step to the next. It is as
 * tall as it is told to be; the list places it.
 */
export function Trace({
  height,
  live = false,
  seed = 5,
  className,
  style,
}: {
  height: number
  live?: boolean
  seed?: number
  className?: string
  style?: CSSProperties
}) {
  // In steps, so a list that grows by a pixel does not have the line drawn again.
  const tall = Math.max(8, Math.round(height / 4) * 4)
  const sketch = useMemo(() => trace(tall, seed), [tall, seed])
  return (
    <Ink
      id={`trace-${tall}`}
      sketch={sketch}
      live={live}
      pen="charcoal"
      weight={1.2}
      frames={3}
      wobble={0.6}
      seed={seed}
      className={className}
      style={style}
    />
  )
}
