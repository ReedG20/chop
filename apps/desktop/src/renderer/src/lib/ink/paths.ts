/**
 * Geometry for things drawn by hand: what a doodle is made of, and the small
 * ways a hand varies it from one frame to the next. Nothing here touches the
 * screen; `press.ts` turns a sketch into pixels.
 */

/** A point on a stroke. Pressure is how hard the pen leans there: 1 is the pen's own weight. */
export type Point = [x: number, y: number] | [x: number, y: number, pressure: number]

export interface Stroke {
  points: Point[]
  /** How much the line rounds its corners: 0 is straight segments, 1 is as round as it goes. */
  curve?: number
  /** Multiplies the pen's weight for this stroke. */
  weight?: number
}

/** A drawing: strokes in the order a hand would make them, in a box of its own units. */
export interface Sketch {
  width: number
  height: number
  strokes: Stroke[]
}

/** A small repeatable random source, so the same doodle is drawn the same way every time. */
export function random(seed: number): () => number {
  let state = (seed | 0) ^ 0x9e3779b9
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A number for a string, for picking a doodle by the thing it stands for. */
export function hash(text: string): number {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** Points along an ellipse's edge, between two angles in degrees (0 is east, 90 is south). */
export function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  steps = Math.max(3, Math.ceil(Math.abs(to - from) / 30))
): Point[] {
  const points: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry])
  }
  return points
}

function length(points: Point[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1])
  }
  return total
}

/** How much line a sketch holds, in its own units. */
export function inkLength(sketch: Sketch): number {
  return sketch.strokes.reduce((total, stroke) => total + length(stroke.points), 0)
}

/**
 * The sketch as far as a hand has got with it: every stroke up to `amount` of
 * the whole length (0 to 1), the last one cut where the pen is.
 */
export function partial(sketch: Sketch, amount: number): Sketch {
  if (amount >= 1) return sketch
  let left = inkLength(sketch) * Math.max(0, amount)
  const strokes: Stroke[] = []
  for (const stroke of sketch.strokes) {
    if (left <= 0) break
    const whole = length(stroke.points)
    if (whole <= left) {
      strokes.push(stroke)
      left -= whole
      continue
    }
    const points: Point[] = [stroke.points[0]!]
    for (let i = 1; i < stroke.points.length; i++) {
      const a = stroke.points[i - 1]!
      const b = stroke.points[i]!
      const step = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (step <= left) {
        points.push(b)
        left -= step
        continue
      }
      const t = step === 0 ? 0 : left / step
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      break
    }
    left = 0
    if (points.length > 1) strokes.push({ ...stroke, points })
  }
  return { ...sketch, strokes }
}

/**
 * The same sketch as a hand would redraw it: every point lands a little off,
 * each stroke sits a little differently, and the whole thing leans a touch.
 * `amount` is how far a point may stray, in the sketch's units.
 */
export function redraw(sketch: Sketch, amount: number, seed: number): Sketch {
  if (amount <= 0) return sketch
  const next = random(seed)
  const lean = (next() - 0.5) * 0.035
  const cos = Math.cos(lean)
  const sin = Math.sin(lean)
  const cx = sketch.width / 2
  const cy = sketch.height / 2
  const strokes = sketch.strokes.map((stroke) => {
    const dx = (next() - 0.5) * amount
    const dy = (next() - 0.5) * amount
    const points = stroke.points.map((point): Point => {
      const x = point[0] + dx + (next() - 0.5) * 2 * amount - cx
      const y = point[1] + dy + (next() - 0.5) * 2 * amount - cy
      const moved: Point = [cx + x * cos - y * sin, cy + x * sin + y * cos]
      if (point[2] !== undefined) moved.push(point[2] * (0.92 + next() * 0.16))
      return moved
    })
    return { ...stroke, points }
  })
  return { ...sketch, strokes }
}

/**
 * A scribble: what a pen does while its owner thinks. Each seed gives a
 * different one, in one of a few manners (loops running along, a tangle, a
 * hatch going back and forth).
 */
export function scribble(seed: number, width = 100, height = 100): Sketch {
  const next = random(seed)
  const manner = Math.floor(next() * 3)
  const points: Point[] = []
  const pad = 0.08
  const x0 = width * pad
  const y0 = height * pad
  const w = width * (1 - 2 * pad)
  const h = height * (1 - 2 * pad)
  if (manner === 0) {
    // Loops running left to right, like a row of joined-up e's.
    const loops = 4
    const steps = loops * 10
    const lean = 0.25 + next() * 0.2
    const rise = (next() - 0.5) * 0.24
    const size = 0.36 + next() * 0.1
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const angle = Math.PI * 0.9 + t * loops * Math.PI * 2
      const swell = 1 - 0.3 * t + 0.12 * Math.sin(t * 9 + seed)
      points.push([
        x0 + w * (0.14 + t * 0.72) + (Math.cos(angle) + lean * Math.sin(angle)) * w * 0.15 * swell,
        y0 + h * (0.5 + (t - 0.5) * rise) + Math.sin(angle) * h * size * swell,
      ])
    }
  } else if (manner === 1) {
    // A tangle: the pen goes round and round the same spot, never the same way twice.
    const steps = 46
    const fx = 3 + Math.floor(next() * 2)
    const fy = fx + 1
    const px = next() * Math.PI * 2
    const py = next() * Math.PI * 2
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const breathe = 0.78 + 0.22 * Math.sin(t * Math.PI * 3 + px)
      points.push([
        x0 + w / 2 + Math.sin(t * Math.PI * 2 * fx + px) * (w / 2) * breathe,
        y0 + h / 2 + Math.sin(t * Math.PI * 2 * fy * 0.5 + py) * (h / 2) * breathe,
      ])
    }
  } else {
    // A hatch: back and forth, drifting across.
    const passes = 8 + Math.floor(next() * 4)
    const slant = 0.18 + next() * 0.14
    for (let i = 0; i <= passes; i++) {
      const t = i / passes
      const up = i % 2 === 0
      const reach = 0.72 + next() * 0.28
      points.push([
        x0 + w * (t * (1 - slant) + (up ? slant : 0)) + (next() - 0.5) * w * 0.05,
        y0 + h * (up ? 0.5 - reach / 2 : 0.5 + reach / 2),
      ])
    }
  }
  return { width, height, strokes: [{ points, curve: manner === 2 ? 0.45 : 0.75 }] }
}

/** A line dragged under a word, with the small dip and rise of a quick hand. */
export function underline(width: number, height: number, seed = 1): Sketch {
  const next = random(seed)
  const y = height * 0.55
  const points: Point[] = [
    [2, y + (next() - 0.5) * height * 0.3, 0.7],
    [width * 0.3, y + (next() - 0.5) * height * 0.5, 1.1],
    [width * 0.65, y + (next() - 0.5) * height * 0.5, 1],
    [width - 2, y + (next() - 0.5) * height * 0.3, 0.6],
  ]
  return { width, height, strokes: [{ points, curve: 0.7 }] }
}

/** The short dash in front of a thing in a list: never level, never the same length twice. */
export function dash(seed = 1, width = 10, height = 6): Sketch {
  const next = random(seed)
  const from = 0.5 + next() * 1.5
  const to = width - 0.5 - next() * 2
  const lift = (next() - 0.5) * 1.6
  const points: Point[] = [
    [from, height / 2 + lift, 1.15],
    [(from + to) / 2, height / 2 + (next() - 0.5) * 0.8, 1],
    [to, height / 2 - lift, 0.75],
  ]
  return { width, height, strokes: [{ points, curve: 0.5 }] }
}

/**
 * One corner of a frame, for the top left: down the side, round, and along
 * the top. Turn it for the other three.
 */
export function corner(size: number, seed = 1): Sketch {
  const next = random(seed)
  const inset = 3
  const round = size * 0.3
  const stray = (): number => (next() - 0.5) * 1.4
  const points: Point[] = [
    [inset + stray(), size - inset, 0.7],
    [inset + stray(), inset + round, 1.1],
    [inset + round * 0.3, inset + round * 0.3, 1.2],
    [inset + round, inset + stray(), 1.1],
    [size - inset, inset + stray(), 0.7],
  ]
  return { width: size, height: size, strokes: [{ points, curve: 0.75 }] }
}

/**
 * A line down the side of a list, joining one step to the next: straight
 * enough to follow, with the wander of a line drawn without a ruler.
 */
export function trace(height: number, seed = 1, width = 8): Sketch {
  const next = random(seed)
  const steps = Math.max(2, Math.round(height / 26))
  const points: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const end = i === 0 || i === steps
    points.push([width / 2 + (end ? 0 : (next() - 0.5) * width * 0.5), 1 + ((height - 2) * i) / steps, end ? 0.7 : 1])
  }
  return { width, height, strokes: [{ points, curve: 0.7 }] }
}
