import { describe, expect, it } from "vitest"

import { DOODLES, GARDEN } from "./doodles"
import { corner, dash, hash, inkLength, partial, random, redraw, scribble, trace, underline, type Sketch } from "./paths"

const square: Sketch = {
  width: 10,
  height: 10,
  strokes: [
    { points: [[0, 0], [10, 0]] },
    { points: [[10, 0], [10, 10], [0, 10]] },
  ],
}

describe("random", () => {
  it("gives the same run for the same seed, between 0 and 1", () => {
    const a = random(7)
    const b = random(7)
    const run = Array.from({ length: 50 }, () => a())
    expect(run).toEqual(Array.from({ length: 50 }, () => b()))
    expect(run.every((value) => value >= 0 && value < 1)).toBe(true)
    expect(random(8)()).not.toBe(run[0])
  })

  it("turns a name into a steady number", () => {
    expect(hash("take.mov")).toBe(hash("take.mov"))
    expect(hash("take.mov")).not.toBe(hash("take.mp4"))
  })
})

describe("partial", () => {
  it("draws a sketch as far as the pen has got", () => {
    expect(inkLength(square)).toBe(30)
    expect(partial(square, 0).strokes).toHaveLength(0)
    expect(partial(square, 1)).toBe(square)
    // A third of the way is the whole first stroke and nothing of the second.
    expect(partial(square, 1 / 3).strokes).toEqual([square.strokes[0]])
    // Half way is the first stroke and half of the second's first side.
    const half = partial(square, 0.5)
    expect(half.strokes).toHaveLength(2)
    expect(half.strokes[1]!.points).toEqual([[10, 0], [10, 5]])
    expect(inkLength(half)).toBeCloseTo(15)
  })
})

describe("redraw", () => {
  it("moves every point a little, and the same way for the same seed", () => {
    const once = redraw(square, 0.5, 3)
    expect(once).toEqual(redraw(square, 0.5, 3))
    expect(once).not.toEqual(redraw(square, 0.5, 4))
    once.strokes.forEach((stroke, s) =>
      stroke.points.forEach((point, p) => {
        const from = square.strokes[s]!.points[p]!
        expect(Math.hypot(point[0] - from[0], point[1] - from[1])).toBeLessThan(2.5)
      })
    )
    expect(redraw(square, 0, 3)).toBe(square)
  })
})

describe("the drawings", () => {
  const inside = (sketch: Sketch, slack: number): boolean =>
    sketch.strokes.every((stroke) =>
      stroke.points.every(
        (point) =>
          point[0] >= -slack && point[0] <= sketch.width + slack && point[1] >= -slack && point[1] <= sketch.height + slack
      )
    )

  it("keeps every doodle on its sheet", () => {
    for (const [name, sketch] of Object.entries({ ...DOODLES, ...GARDEN })) {
      expect(sketch.strokes.length, name).toBeGreaterThan(0)
      expect(sketch.strokes.every((stroke) => stroke.points.length > 1), name).toBe(true)
      expect(inside(sketch, 2), name).toBe(true)
    }
  })

  it("keeps scribbles and lines inside the box they are given", () => {
    for (let seed = 1; seed <= 12; seed++) {
      expect(inside(scribble(seed), 0), `scribble ${seed}`).toBe(true)
      expect(inside(underline(120, 8, seed), 1), `underline ${seed}`).toBe(true)
      expect(inside(trace(200, seed), 0), `trace ${seed}`).toBe(true)
      expect(inside(dash(seed), 0), `dash ${seed}`).toBe(true)
      expect(inside(corner(44, seed), 0), `corner ${seed}`).toBe(true)
    }
  })

  it("draws a different scribble for a different seed, in more than one manner", () => {
    const curves = new Set(Array.from({ length: 12 }, (_, i) => scribble(i + 1).strokes[0]!.points.length))
    expect(curves.size).toBeGreaterThan(1)
    expect(scribble(3)).toEqual(scribble(3))
  })

  it("runs a trace from the top of its box to the bottom", () => {
    const points = trace(120, 2).strokes[0]!.points
    expect(points[0]![1]).toBe(1)
    expect(points[points.length - 1]![1]).toBe(119)
  })
})
