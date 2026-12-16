import { describe, expect, it } from "vitest"

import { rulerScale, rulerTicks } from "./ruler"

/** Every zoom the timeline allows, in small steps. */
function zooms(): number[] {
  const out = []
  for (let px = 2; px <= 800; px *= 1.07) out.push(px)
  out.push(800)
  return out
}

describe("rulerScale", () => {
  it("keeps the labelled and shorter ticks where they always were", () => {
    expect(rulerScale(80)).toMatchObject({ step: 1, divisions: 5 })
    expect(rulerScale(800)).toMatchObject({ step: 0.1, divisions: 3 })
    expect(rulerScale(2)).toMatchObject({ step: 60, divisions: 5 })
  })

  it("spaces the finest ticks alike at every zoom, so the swell is the same shape", () => {
    for (const px of zooms()) {
      const { step, divisions, fine } = rulerScale(px)
      const apart = (step / divisions / fine) * px
      expect(apart, `at ${px}px a second`).toBeGreaterThanOrEqual(5.5)
      expect(apart, `at ${px}px a second`).toBeLessThanOrEqual(9)
    }
  })
})

describe("rulerTicks", () => {
  it("sorts ticks into tiers that divide one another evenly", () => {
    // A second between labels, five parts to each, two finest ticks to a part.
    const scale = { step: 1, divisions: 5, fine: 2 }
    const ticks = rulerTicks(scale, 0, 1)
    expect(ticks.map((tick) => tick.tier)).toEqual([
      "major",
      "fine",
      "minor",
      "fine",
      "minor",
      "fine",
      "minor",
      "fine",
      "minor",
      "fine",
      "major",
    ])
    expect(ticks[3]!.time).toBeCloseTo(0.3, 9)
    expect(ticks.at(-1)!.time).toBeCloseTo(1, 9)
  })

  it("adds nothing when the shorter ticks are already close enough", () => {
    const ticks = rulerTicks({ step: 1, divisions: 5, fine: 1 }, 0, 2)
    expect(ticks.filter((tick) => tick.tier === "fine")).toEqual([])
    expect(ticks).toHaveLength(11)
  })

  it("numbers a tick by its place on the timeline, not in the view", () => {
    const scale = { step: 1, divisions: 5, fine: 2 }
    const ticks = rulerTicks(scale, 120, 121)
    expect(ticks[0]).toMatchObject({ index: 1200, tier: "major" })
    expect(ticks[0]!.time).toBeCloseTo(120, 9)
    expect(ticks).toHaveLength(11)
    // Nothing is drawn before time zero.
    expect(rulerTicks(scale, -3, 0.1).map((tick) => tick.index)).toEqual([0, 1])
  })
})
