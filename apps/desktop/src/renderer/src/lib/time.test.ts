import { describe, expect, it } from "vitest"

import { duration, fileSize, relativeTime, rulerLabel, rulerStep, timecode, trimNumber } from "./time"

describe("timecode", () => {
  it("shows minutes, seconds and hundredths", () => {
    expect(timecode(0)).toBe("0:00.00")
    expect(timecode(3.5)).toBe("0:03.50")
    expect(timecode(63.257)).toBe("1:03.26")
  })

  it("carries rounding into the next second and minute", () => {
    expect(timecode(59.999)).toBe("1:00.00")
    expect(timecode(0.996)).toBe("0:01.00")
  })

  it("treats nonsense as zero", () => {
    expect(timecode(-4)).toBe("0:00.00")
    expect(timecode(Number.NaN)).toBe("0:00.00")
  })
})

describe("duration", () => {
  it("reads naturally at every scale", () => {
    expect(duration(4.24)).toBe("4.2s")
    expect(duration(6)).toBe("6s")
    expect(duration(42.4)).toBe("42s")
    expect(duration(83)).toBe("1:23")
    expect(duration(3723)).toBe("1:02:03")
    expect(duration(null)).toBe("")
  })
})

describe("trimNumber", () => {
  it("drops trailing zeros", () => {
    expect(trimNumber(3)).toBe("3")
    expect(trimNumber(3.2)).toBe("3.2")
    expect(trimNumber(3.256)).toBe("3.26")
    expect(trimNumber(1 / 3, 3)).toBe("0.333")
  })
})

describe("ruler", () => {
  it("picks the finest step whose labels still have room", () => {
    expect(rulerStep(100)).toBe(1)
    expect(rulerStep(800)).toBe(0.1)
    expect(rulerStep(2)).toBe(60)
    expect(rulerStep(0.0001)).toBe(3600)
  })

  it("labels whole and fractional steps", () => {
    expect(rulerLabel(75, 5)).toBe("1:15")
    expect(rulerLabel(1.5, 0.5)).toBe("0:01.5")
    expect(rulerLabel(2 / 30, 1 / 30)).toBe("0:00.07")
  })
})

describe("relativeTime", () => {
  const now = Date.UTC(2026, 11, 12, 12)
  it("stays coarse", () => {
    expect(relativeTime(now - 5_000, now)).toBe("Just now")
    expect(relativeTime(now - 5 * 60_000, now)).toBe("5 min ago")
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe("3 hr ago")
    expect(relativeTime(now - 30 * 3_600_000, now)).toBe("Yesterday")
    expect(relativeTime(now - 4 * 86_400_000, now)).toBe("4 days ago")
  })
})

describe("fileSize", () => {
  it("never shows zero for a real file", () => {
    expect(fileSize(10)).toBe("1 KB")
    expect(fileSize(2_379_098)).toBe("2.3 MB")
    expect(fileSize(3 * 1024 ** 3)).toBe("3 GB")
  })
})
