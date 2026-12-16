import { EPSILON } from "@workspace/composition"

import { rulerStep } from "./time"

/**
 * How far apart the finest ticks aim to be, in pixels. They lie flat until the
 * pointer comes near, so the ruler at rest is no busier for them; this close
 * together, the ones that rise draw a curve rather than a few lone posts.
 */
export const FINE_TICK_PIXELS = 7

export type TickTier = "major" | "minor" | "fine"

export interface RulerScale {
  /** Seconds between the ticks that carry a label. */
  step: number
  /** How many parts each of those is divided into by the shorter ticks. */
  divisions: number
  /** How many parts each of those is divided into again by the finest ticks. */
  fine: number
}

export interface RulerTick {
  /** Counted from time zero in the finest ticks, so it stays the same tick as the view scrolls. */
  index: number
  time: number
  tier: TickTier
}

/** The ruler's graduations at a zoom. The finest tier is chosen in pixels, so it is as dense at every zoom. */
export function rulerScale(pxPerSecond: number): RulerScale {
  const step = rulerStep(pxPerSecond)
  const divisions = step <= 1 / 30 + EPSILON ? 1 : step <= 0.1 + EPSILON ? 3 : 5
  const minorPixels = (step / divisions) * pxPerSecond
  const fine = Math.min(8, Math.max(1, Math.round(minorPixels / FINE_TICK_PIXELS)))
  return { step, divisions, fine }
}

/** Every tick between two times, the ends included. */
export function rulerTicks(scale: RulerScale, from: number, to: number): RulerTick[] {
  const perStep = scale.divisions * scale.fine
  const unit = scale.step / perStep
  const first = Math.max(0, Math.floor(from / unit + EPSILON))
  const last = Math.ceil(to / unit - EPSILON)
  const ticks: RulerTick[] = []
  for (let index = first; index <= last; index++) {
    ticks.push({
      index,
      time: index * unit,
      tier: index % perStep === 0 ? "major" : index % scale.fine === 0 ? "minor" : "fine",
    })
  }
  return ticks
}
