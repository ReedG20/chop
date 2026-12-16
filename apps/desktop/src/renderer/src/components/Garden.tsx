import { useEffect, useMemo, useState, type CSSProperties } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { DOODLES, GARDEN, type DoodleName, type GardenName } from "@/lib/ink/doodles"
import { random } from "@/lib/ink/paths"
import type { Pen } from "@/lib/ink/press"

import { Ink } from "./ink"

/**
 * What grows in the bottom corner of the launcher: an overgrown patch of
 * flowers, grass and small sketches in ink, thick in the corner and thinning
 * out along the foot of the panel. It is drawn the way a margin gets filled
 * during a long phone call: different pens, different sizes, things leaning
 * into each other, most of them gone over twice. It never holds still.
 *
 * The patch is planted from a seed, so it is the same garden every time.
 * It is decoration and says so to nothing: no words, no buttons, no focus.
 */

interface Plant {
  sketch: GardenName | DoodleName
  /** How far in from the right edge its foot is, and how far up, in pixels. */
  right: number
  bottom: number
  /** How tall it is drawn, in pixels. */
  tall: number
  /** How far it leans, in degrees. */
  lean: number
  pen: Pen
  weight: number
  /** A lighter first go at the same thing, showing through from underneath. */
  under: boolean
  seed: number
}

/** What grows, and how much of each: the commoner a thing, the more often it is named. */
const TALL: GardenName[] = ["daisy", "rose", "rays", "pom", "cattail", "scrawl", "tulip", "bells", "fern", "sprig"]
const SHORT: GardenName[] = ["tuft", "blades", "sprout", "mushroom", "tuft", "blades", "sprig", "tulip"]
const AIR: (GardenName | DoodleName)[] = ["butterfly", "bee", "heart", "star", "butterfly"]

const WIDTH = 640
const HEIGHT = 260

function plant(seed: number): Plant[] {
  const next = random(seed)
  const pick = <T,>(from: T[]): T => from[Math.floor(next() * from.length)]!
  const pen = (): Pen => {
    const roll = next()
    return roll < 0.45 ? "charcoal" : roll < 0.75 ? "brush" : "pencil"
  }
  // One place in each stretch of the bed, bunched towards the corner: crowded there, never a heap.
  const spot = (index: number, of: number, bunch: number): number => ((index + 0.15 + next() * 0.7) / of) ** bunch
  // A fat pen on a small drawing is a blot, so the line thins with the plant.
  const line = (tall: number, from: number, spread: number): number =>
    (from + next() * spread) * Math.min(1.25, Math.max(0.55, tall / 120))
  const bed: Plant[] = []

  // The tall things: biggest in the corner, fewer and smaller further along.
  const talls = 11
  for (let i = 0; i < talls; i++) {
    const along = spot(i, talls, 1.45)
    const tall = (104 + next() * 104) * (1 - along * 0.58)
    const chosen = pen()
    bed.push({
      sketch: pick(TALL),
      right: 34 + along * (WIDTH - 170),
      bottom: -6 - next() * 8,
      tall,
      lean: (next() - 0.5) * 20,
      pen: chosen,
      weight: line(tall, chosen === "pencil" ? 1.6 : 1.4, 1.2),
      under: next() < 0.6,
      seed: 3 + i,
    })
  }
  // The undergrowth, all along the foot.
  const shorts = 16
  for (let i = 0; i < shorts; i++) {
    const along = spot(i, shorts, 1.15)
    const tall = 24 + next() * 44 * (1 - along * 0.4)
    bed.push({
      sketch: pick(SHORT),
      right: 12 + along * (WIDTH - 60),
      bottom: -5 - next() * 5,
      tall,
      lean: (next() - 0.5) * 26,
      pen: pen(),
      weight: line(tall, 2.2, 1.2),
      under: next() < 0.3,
      seed: 40 + i,
    })
  }
  // Whatever is in the air above it.
  const fliers = 4
  for (let i = 0; i < fliers; i++) {
    const along = spot(i, fliers, 1.2)
    const tall = 12 + next() * 9
    bed.push({
      sketch: pick(AIR),
      right: 40 + along * (WIDTH - 260),
      bottom: 120 + next() * 90 - along * 70,
      tall,
      lean: (next() - 0.5) * 44,
      pen: next() < 0.5 ? "charcoal" : "brush",
      weight: 1.3 + next() * 0.4,
      under: false,
      seed: 80 + i,
    })
  }
  // Painted back to front: the small things in front of the tall ones.
  return bed.sort((a, b) => b.tall - a.tall)
}

const sketchOf = (name: Plant["sketch"]) =>
  name in GARDEN ? GARDEN[name as GardenName] : DOODLES[name as DoodleName]

export function Garden({ className }: { className?: string }) {
  const bed = useMemo(() => plant(11), [])
  // Planted a few at a time, between frames: drawing the whole patch at once
  // would hold the window up while it opens.
  const [grown, setGrown] = useState(0)
  useEffect(() => {
    if (grown >= bed.length) return
    const timer = window.setTimeout(() => setGrown((count) => Math.min(bed.length, count + 3)), grown === 0 ? 120 : 40)
    return () => window.clearTimeout(timer)
  }, [grown, bed.length])
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute right-0 bottom-0 select-none text-foreground", className)}
      style={{ width: WIDTH, height: HEIGHT }}
      data-testid="garden"
    >
      {bed.slice(0, grown).map((item, index) => {
        const sketch = sketchOf(item.sketch)
        const scale = item.tall / sketch.height
        const width = sketch.width * scale
        // Each starts its loop somewhere different, so the patch is never all on one frame.
        const timing = { "--ink-phase": `${-((index * 137) % 600)}ms` } as CSSProperties
        return (
          <span
            key={index}
            className="absolute"
            style={{
              right: item.right - width / 2,
              bottom: item.bottom,
              transform: `rotate(${item.lean}deg)`,
              transformOrigin: "50% 100%",
            }}
          >
            {item.under && (
              <Ink
                id={`garden-under-${item.sketch}`}
                sketch={sketch}
                scale={scale}
                pen="pencil"
                weight={item.weight * 0.9}
                frames={3}
                reveal={6}
                wobble={2.6}
                seed={item.seed + 100}
                draw
                live
                className="absolute inset-0 opacity-70"
                style={timing}
              />
            )}
            <Ink
              id={`garden-${item.sketch}`}
              sketch={sketch}
              scale={scale}
              pen={item.pen}
              weight={item.weight}
              // An odd one out now and then, so the patch never repeats in step.
              frames={index % 3 === 0 ? 4 : 3}
              reveal={8}
              wobble={1.1 + (index % 4) * 0.35}
              seed={item.seed}
              draw
              live
              className="block"
              style={timing}
            />
          </span>
        )
      })}
    </div>
  )
}
