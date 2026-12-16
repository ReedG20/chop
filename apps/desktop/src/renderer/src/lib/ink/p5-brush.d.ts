/**
 * The part of p5.brush's standalone build that Chop uses. The package ships no
 * types; this is read off its `src/index.standalone.js` for the pinned version.
 */
declare module "p5.brush/standalone" {
  export type BrushPoint = [x: number, y: number] | [x: number, y: number, pressure: number]

  export interface BrushParams {
    type?: "default" | "spray" | "marker" | "custom" | "image"
    /** Thickness of the tip, in canvas units. */
    weight: number
    /** How far stamps stray sideways, in canvas units. */
    scatter: number
    /** 0 (fuzzy) to 1 (crisp). */
    sharpness?: number | null
    /** Higher is denser and smoother. */
    grain?: number | null
    /** 0 to 255. */
    opacity: number
    /** Gap between stamps along the stroke, in canvas units. */
    spacing: number
    pressure:
      | [start: number, end: number]
      | [start: number, middle: number, end: number]
      | ((t: number) => number)
      | { mode?: "gaussian"; curve: [number, number]; min_max: [number, number] }
    rotate?: "none" | "natural" | "random"
    markerTip?: boolean
    /** Marker only: a chisel nib. */
    nib?: { angle: number; thickness: number }
    /** 0 to 1: how much one stroke's darkness differs from the next. */
    noise?: number
  }

  /** Points drawing at a canvas. The origin of every drawing call is the canvas's centre. */
  export function load(target: HTMLCanvasElement | OffscreenCanvas): void
  export function clear(color?: string): void
  /** Flushes what has been drawn since the last call onto the canvas. */
  export function render(): void
  export function seed(value: number): void
  export function noiseSeed(value: number): void
  export function add(name: string, params: BrushParams): void
  export function box(): string[]
  export function set(name: string, color: string, weight?: number): void
  export function noField(): void
  export function noFill(): void
  export function noHatch(): void
  export function spline(points: BrushPoint[], curvature?: number): unknown
  export function line(x1: number, y1: number, x2: number, y2: number): void
}
