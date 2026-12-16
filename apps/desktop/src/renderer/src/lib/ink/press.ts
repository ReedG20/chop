import * as brush from "p5.brush/standalone"
import type { BrushParams } from "p5.brush/standalone"

import { partial, redraw, type Sketch } from "./paths"

/**
 * Draws sketches with a textured pen and hands them back as strips of frames.
 *
 * p5.brush makes the marks. It draws beautifully and not quickly, and it needs
 * a WebGL canvas, so nothing on screen is ever drawn live: a sketch is drawn
 * once, a few times over with the small differences of a hand redrawing it,
 * onto one hidden canvas, and kept as a strip of frames. Showing it is then a
 * CSS mask stepping along the strip, in whatever colour the text is.
 */

export type Pen = "charcoal" | "pencil" | "brush" | "marker"

/**
 * The pens, at the size they have on a canvas of device pixels when the line
 * is meant to be one CSS pixel wide. `reach` is how far outside its path a
 * pen's marks can land, as a share of the line's width.
 */
const PENS: Record<Pen, { params: BrushParams; reach: number }> = {
  // Soft, dry and scattered: the default hand.
  charcoal: {
    params: {
      weight: 0.36,
      scatter: 0.62,
      sharpness: 0.7,
      grain: 2.4,
      opacity: 195,
      spacing: 0.03,
      pressure: { curve: [0.15, 0.4], min_max: [1.15, 0.9] },
    },
    reach: 1.6,
  },
  // Thinner and greyer, for lines that sit behind other things.
  pencil: {
    params: {
      weight: 0.3,
      scatter: 0.4,
      sharpness: 0.45,
      grain: 0.9,
      opacity: 190,
      spacing: 0.08,
      pressure: { curve: [0.1, 0.3], min_max: [1.15, 0.85] },
    },
    reach: 1.3,
  },
  // Wet and solid, swelling in the middle of the stroke like the Chop wordmark.
  brush: {
    params: {
      weight: 0.62,
      scatter: 0.2,
      sharpness: 0.85,
      grain: 5,
      opacity: 215,
      spacing: 0.03,
      pressure: [0.55, 1.25, 0.6],
    },
    reach: 1.4,
  },
  // Broad, flat and see-through, for highlighting.
  marker: {
    params: {
      type: "marker",
      weight: 1,
      scatter: 0.06,
      opacity: 26,
      spacing: 0.03,
      pressure: { curve: [0.35, 0.25], min_max: [1.1, 0.92] },
      markerTip: false,
    },
    reach: 1,
  },
}

export interface PressOptions {
  pen?: Pen
  /** How wide the line is, in CSS pixels. */
  weight?: number
  /** CSS pixels per unit of the sketch. */
  scale?: number
  /** How many times the finished sketch is redrawn, to step between. */
  frames?: number
  /** Frames of the sketch being drawn, before the finished ones. 0 for none. */
  reveal?: number
  /** How far a redrawn point may stray, in CSS pixels. */
  wobble?: number
  seed?: number
}

/** A sketch as drawn: one image holding every frame side by side. */
export interface Strip {
  url: string
  /** Size of one frame, in CSS pixels, with the margin round the sketch. */
  width: number
  height: number
  /** Room left on every side for marks that land outside the sketch's own box. */
  margin: number
  /** All the frames: first the ones of it being drawn, then the finished ones. */
  frames: number
  reveal: number
}

const strips = new Map<string, Strip | null>()
/** How many drawn sketches are remembered. */
const KEPT = 600
const added = new Set<string>()
let surface: HTMLCanvasElement | null = null
let scratch: HTMLCanvasElement | null = null
/** Set once a WebGL2 canvas could not be had, or was lost and could not be had again. */
let broken = false

function density(): number {
  // Texture needs the pixels even on a plain display.
  return Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)))
}

function prepare(width: number, height: number): boolean {
  if (broken) return false
  try {
    if (!surface) {
      surface = document.createElement("canvas")
      surface.addEventListener("webglcontextlost", () => {
        // What has been drawn is kept; the next sketch gets a fresh canvas.
        surface = null
        added.clear()
      })
    }
    // The canvas only grows: a small sketch is drawn in the corner of a large one.
    const w = Math.max(surface.width, width)
    const h = Math.max(surface.height, height)
    if (surface.width !== w || surface.height !== h) {
      surface.width = w
      surface.height = h
    }
    brush.load(surface)
    return true
  } catch {
    broken = true
    surface = null
    return false
  }
}

/** p5.brush sizes its pens in canvas units, so each line width gets a pen of its own. */
function penFor(pen: Pen, size: number): string {
  // A step of an eighth of a pixel is finer than anyone can see and keeps the list short.
  const step = Math.max(1, Math.round(size * 8)) / 8
  const name = `chop-${pen}-${step}`
  if (!added.has(name)) {
    const params = PENS[pen].params
    brush.add(name, {
      ...params,
      weight: params.weight * step,
      scatter: params.scatter * step,
      spacing: params.spacing * step,
    })
    added.add(name)
  }
  return name
}

function draw(sketch: Sketch, pen: string, k: number, left: number, top: number): void {
  // p5.brush measures from the middle of the canvas.
  const ox = left - surface!.width / 2
  const oy = top - surface!.height / 2
  for (const stroke of sketch.strokes) {
    if (stroke.points.length < 2) continue
    brush.set(pen, "#000000", stroke.weight ?? 1)
    brush.spline(
      stroke.points.map((point) =>
        point[2] === undefined
          ? [point[0] * k + ox, point[1] * k + oy]
          : [point[0] * k + ox, point[1] * k + oy, point[2]]
      ),
      stroke.curve ?? 0.6
    )
  }
}

/**
 * Draws a sketch and returns its strip of frames, or null where there is no
 * WebGL to draw with. The same sketch with the same options is drawn once and
 * then remembered under `key`.
 */
export function press(key: string, sketch: Sketch, options: PressOptions = {}): Strip | null {
  const {
    pen = "charcoal",
    weight = 1.5,
    scale = 1,
    frames = 3,
    reveal = 0,
    wobble = 0.5,
    seed = 1,
  } = options
  const dpr = typeof window === "undefined" ? 2 : density()
  const id = `${key}|${pen}|${weight}|${scale}|${frames}|${reveal}|${wobble}|${seed}|${dpr}`
  const known = strips.get(id)
  if (known !== undefined) {
    // Moved to the back of the queue, so what is used stays and what is not goes first.
    strips.delete(id)
    strips.set(id, known)
    return known
  }
  if (typeof document === "undefined") return null

  // A pen's marks scatter past its path, and a redrawn point strays: leave room, so
  // nothing is cut off at the edge of a frame or lands in the next one.
  const margin = Math.ceil(PENS[pen].reach * weight + wobble + 1)
  const width = Math.max(1, Math.round(sketch.width * scale)) + 2 * margin
  const height = Math.max(1, Math.round(sketch.height * scale)) + 2 * margin
  const fw = width * dpr
  const fh = height * dpr
  const count = reveal + frames
  let strip: Strip | null = null

  if (prepare(fw * count, fh)) {
    try {
      const name = penFor(pen, weight * dpr)
      const k = scale * dpr
      brush.noField()
      brush.clear("#ffffff")
      for (let frame = 0; frame < count; frame++) {
        brush.seed(seed * 7919 + frame * 104729)
        brush.noiseSeed(seed * 31 + frame)
        // In the sketch's own units, so a small doodle and a large one wobble alike on screen.
        const shaken = redraw(sketch, wobble / scale, seed * 131 + frame)
        const drawn = frame < reveal ? partial(shaken, (frame + 1) / (reveal + 1)) : shaken
        draw(drawn, name, k, frame * fw + margin * dpr, margin * dpr)
      }
      brush.render()

      scratch ??= document.createElement("canvas")
      scratch.width = fw * count
      scratch.height = fh
      const context = scratch.getContext("2d", { willReadFrequently: true })!
      context.drawImage(surface!, 0, 0, fw * count, fh, 0, 0, fw * count, fh)
      // Black on white becomes ink on nothing: how dark a pixel is, is how much ink it holds.
      const image = context.getImageData(0, 0, fw * count, fh)
      const data = image.data
      for (let i = 0; i < data.length; i += 4) {
        const ink = 255 - data[i]!
        data[i] = data[i + 1] = data[i + 2] = 0
        data[i + 3] = ink
      }
      context.putImageData(image, 0, 0)
      strip = { url: scratch.toDataURL("image/png"), width, height, margin, frames: count, reveal }
    } catch {
      strip = null
    }
  }
  strips.set(id, strip)
  // Lines drawn to fit a box come in every size; let the longest unused go.
  // Anything still on screen holds its own copy of the picture.
  if (strips.size > KEPT) strips.delete(strips.keys().next().value!)
  return strip
}
