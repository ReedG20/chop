import { describe, expect, it } from "vitest"

import { DOT_FULL, DOT_LEAST, dotGrid, dotRadius, snapPitch } from "./dots"

describe("dotRadius", () => {
  it("leaves black as empty paper and makes white a dot that closes the gaps", () => {
    expect(dotRadius(0, 8)).toBe(0)
    expect(dotRadius(1, 8)).toBeCloseTo(DOT_FULL * 8)
    // Dots on a square grid leave no paper once they reach half the diagonal.
    expect(dotRadius(1, 8)).toBeGreaterThan(8 * Math.SQRT1_2)
  })

  it("grows with brightness, in step with it", () => {
    let last = 0
    for (let brightness = 0.1; brightness <= 1; brightness += 0.1) {
      const radius = dotRadius(brightness, 7)
      expect(radius).toBeGreaterThan(last)
      last = radius
    }
    expect(dotRadius(0.5, 7)).toBeCloseTo(dotRadius(1, 7) / 2)
  })

  it("drops the specks", () => {
    expect(dotRadius((DOT_LEAST / DOT_FULL) * 0.9, 7)).toBe(0)
    expect(dotRadius((DOT_LEAST / DOT_FULL) * 1.1, 7)).toBeGreaterThan(0)
  })

  it("does not trust its input", () => {
    expect(dotRadius(-3, 7)).toBe(0)
    expect(dotRadius(9, 7)).toBeCloseTo(DOT_FULL * 7)
  })
})

describe("snapPitch", () => {
  it("lands on whole device pixels", () => {
    expect(snapPitch(3.5, 2)).toBe(3.5)
    expect(snapPitch(3.5, 1)).toBe(4)
    expect(snapPitch(3.4, 2)).toBe(3.5)
    expect((snapPitch(3.5, 1.5) * 1.5) % 1).toBeCloseTo(0)
  })

  it("never comes to nothing", () => {
    expect(snapPitch(0.1, 1)).toBe(1)
    expect(snapPitch(3.5, 0)).toBe(4)
  })
})

describe("dotGrid", () => {
  it("fits whole cells and centres them", () => {
    expect(dotGrid(100, 50, 8)).toEqual({ cols: 12, rows: 6, left: 2, top: 1 })
  })

  it("takes a box that is an exact number of cells", () => {
    expect(dotGrid(196, 196, 3.5)).toEqual({ cols: 56, rows: 56, left: 0, top: 0 })
  })

  it("has no cells in a box smaller than one", () => {
    expect(dotGrid(3, 40, 8).cols).toBe(0)
  })
})
