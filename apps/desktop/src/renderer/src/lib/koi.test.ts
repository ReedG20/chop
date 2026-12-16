import { describe, expect, it } from "vitest"

import {
  BODY_END,
  COATS,
  FIN_ROOM,
  JOINTS,
  MARKS_ACROSS,
  MARKS_ALONG,
  type Koi,
  type Plate,
  type Pond,
  type Pose,
  backTone,
  boundsOf,
  clarity,
  comeBack,
  coatOf,
  distanceToRect,
  enter,
  finAngle,
  halfWidth,
  isGone,
  leave,
  makeKoi,
  makePlate,
  makePose,
  markAt,
  paint,
  place,
  pose,
  school,
  seeded,
  seedOf,
  showing,
  startle,
  stepKoi,
  sunk,
  tailSpread,
  turnTo,
} from "./koi"

const FRAME = 1 / 60

/** The chat's body in a window of the usual size, with the message box where it sits in an empty chat. */
function pond(width = 1468, height = 818): Pond {
  return {
    width,
    height,
    box: { left: width / 2 - 360, right: width / 2 + 360, top: height * 0.39, bottom: height * 0.39 + 85 },
    pointer: null,
    home: { x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 },
  }
}

/** The fish a pond opens with. */
function stock(water: Pond, seed = 11): Koi[] {
  return school(water.width, water.height).map((berth, index) =>
    makeKoi(seed + index * 7919, berth.length, berth.coat, { x: berth.x * water.width, y: berth.y * water.height }, berth.heading)
  )
}

function swim(fish: Koi[], water: Pond, seconds: number, each?: (time: number) => void): void {
  for (let time = 0; time < seconds; time += FRAME) {
    for (const koi of fish) stepKoi(koi, FRAME, water, fish)
    each?.(time)
  }
}

describe("seeded", () => {
  it("gives the same numbers for the same seed, between 0 and 1", () => {
    const a = seeded(42)
    const b = seeded(42)
    for (let i = 0; i < 50; i++) {
      const value = a()
      expect(value).toBe(b())
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
    expect(seeded(43)()).not.toBe(seeded(42)())
  })

  it("makes a seed from a name", () => {
    expect(seedOf("/films/night-market")).toBe(seedOf("/films/night-market"))
    expect(seedOf("/films/night-market")).not.toBe(seedOf("/films/wedding"))
  })
})

describe("the shape of a koi", () => {
  it("has a round snout, is broadest behind the gills and narrow at the root of the tail", () => {
    expect(halfWidth(0)).toBe(0)
    const broadest = halfWidth(0.28)
    for (let s = 0; s <= 1; s += 0.01) expect(halfWidth(s)).toBeLessThanOrEqual(broadest + 1e-9)
    // The snout is round, not square: it is well short of the full width a little way back, and no point either.
    expect(halfWidth(0.04)).toBeGreaterThan(broadest * 0.4)
    expect(halfWidth(0.04)).toBeLessThan(broadest * 0.62)
    expect(halfWidth(BODY_END)).toBeLessThan(broadest / 4)
    // A koi from above: between a sixth and a quarter as wide as it is long.
    expect(broadest * 2).toBeGreaterThan(0.16)
    expect(broadest * 2).toBeLessThan(0.24)
  })

  it("has no corners along the flank", () => {
    for (let s = 0.05; s < BODY_END; s += 0.005) {
      expect(Math.abs(halfWidth(s + 0.005) - halfWidth(s))).toBeLessThan(0.008)
    }
  })

  it("opens its tail into a fan", () => {
    expect(tailSpread(BODY_END)).toBeCloseTo(halfWidth(BODY_END), 5)
    expect(tailSpread(1)).toBeGreaterThan(tailSpread(BODY_END) * 3)
    for (let s = BODY_END; s < 1; s += 0.02) expect(tailSpread(s + 0.02)).toBeGreaterThan(tailSpread(s))
  })

  it("is the same fish for the same seed", () => {
    const a = makeKoi(5, 300, 0, { x: 100, y: 100 }, 0.3)
    const b = makeKoi(5, 300, 0, { x: 100, y: 100 }, 0.3)
    expect([...a.joints]).toEqual([...b.joints])
    expect([...a.marks]).toEqual([...b.marks])
    const c = makeKoi(6, 300, 0, { x: 100, y: 100 }, 0.3)
    expect([...c.marks]).not.toEqual([...a.marks])
  })
})

describe("the marks on a back", () => {
  const fish = (coat: number, seed: number): Koi => makeKoi(seed, 300, coat, { x: 0, y: 0 }, 0)
  const share = (koi: Koi): number => koi.marks.reduce((sum, value) => sum + value, 0) / koi.marks.length

  it("are a small picture of how much mark is where, from none to all", () => {
    const koi = fish(0, 3)
    expect(koi.marks.length).toBe(MARKS_ALONG * MARKS_ACROSS)
    for (const value of koi.marks) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
    }
  })

  it("cover their coat's share of the back whatever the seed: none bare, none all mark", () => {
    for (let seed = 1; seed <= 40; seed++) {
      expect(share(fish(0, seed))).toBeGreaterThan(0.22)
      expect(share(fish(0, seed))).toBeLessThan(0.38)
      expect(share(fish(2, seed))).toBeGreaterThan(0.1)
      expect(share(fish(2, seed))).toBeLessThan(0.22)
    }
  })

  it("leave one coat with no marks at all", () => {
    for (let seed = 1; seed <= 10; seed++) expect(fish(1, seed).marks.every((value) => value === 0)).toBe(true)
  })

  it("keep off the snout and the root of the tail", () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const coat of [0, 2]) {
        const koi = fish(coat, seed)
        for (let u = -1; u <= 1; u += 0.1) {
          expect(markAt(koi, 0.05, u)).toBeLessThan(0.05)
          expect(markAt(koi, 0.98, u)).toBeLessThan(0.05)
        }
      }
    }
  })

  it("have soft edges, and are whole inside them", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const koi = fish(0, seed)
      let between = 0
      let full = 0
      for (const value of koi.marks) {
        if (value > 0.1 && value < 0.9) between++
        if (value >= 0.9) full++
      }
      // A few dots of in-between at every edge, round a body of mark: not a hard outline, and not all haze.
      expect(between).toBeGreaterThan(koi.marks.length * 0.015)
      expect(full).toBeGreaterThan(between * 0.6)
    }
  })

  it("are broken into steps along the back, not one saddle", () => {
    let stepped = 0
    for (let seed = 1; seed <= 40; seed++) {
      const koi = fish(0, seed)
      // Walk down the back and count the stretches that carry a mark somewhere across them.
      let steps = 0
      let on = false
      for (let i = 0; i < MARKS_ALONG; i++) {
        let most = 0
        for (let j = 0; j < MARKS_ACROSS; j++) most = Math.max(most, koi.marks[j * MARKS_ALONG + i]!)
        if (most > 0.5 && !on) steps++
        on = most > 0.5
      }
      expect(steps).toBeGreaterThanOrEqual(1)
      if (steps >= 2) stepped++
    }
    expect(stepped).toBeGreaterThan(28)
  })
})

describe("the spine", () => {
  it("keeps every joint the same distance from the one before, however the fish turns", () => {
    const water = pond()
    const fish = stock(water)
    swim(fish, water, 20, (time) => {
      if (Math.abs(time - 6) < FRAME / 2) for (const koi of fish) startle(koi, water)
    })
    for (const koi of fish) {
      const segment = koi.length / (JOINTS - 1)
      for (let i = 1; i < JOINTS; i++) {
        const gap = Math.hypot(koi.joints[i * 2]! - koi.joints[i * 2 - 2]!, koi.joints[i * 2 + 1]! - koi.joints[i * 2 - 1]!)
        expect(gap).toBeCloseTo(segment, 3)
      }
    }
  })

  it("never folds sharply", () => {
    const water = pond()
    const fish = stock(water)
    let sharpest = 0
    swim(fish, water, 30, (time) => {
      if (Math.abs(time - 4) < FRAME / 2 || Math.abs(time - 15) < FRAME / 2) for (const koi of fish) startle(koi, water)
      for (const koi of fish) {
        for (let i = 2; i < JOINTS; i++) {
          const a = Math.atan2(koi.joints[i * 2 - 1]! - koi.joints[i * 2 - 3]!, koi.joints[i * 2 - 2]! - koi.joints[i * 2 - 4]!)
          const b = Math.atan2(koi.joints[i * 2 + 1]! - koi.joints[i * 2 - 1]!, koi.joints[i * 2]! - koi.joints[i * 2 - 2]!)
          sharpest = Math.max(sharpest, Math.abs(turnTo(a, b)))
        }
      }
    })
    expect(sharpest).toBeLessThan(0.36)
  })

  it("swings its tail more than its head as it swims", () => {
    const water = pond()
    const koi = makeKoi(9, 300, 0, { x: 300, y: 400 }, 0)
    const posed = makePose()
    let head = 0
    let tail = 0
    swim([koi], water, 6, () => {
      pose(koi, posed)
      const last = JOINTS - 1
      head = Math.max(head, Math.hypot(posed.points[0]! - koi.joints[0]!, posed.points[1]! - koi.joints[1]!))
      tail = Math.max(tail, Math.hypot(posed.points[last * 2]! - koi.joints[last * 2]!, posed.points[last * 2 + 1]! - koi.joints[last * 2 + 1]!))
    })
    expect(tail).toBeGreaterThan(koi.length * 0.05)
    expect(tail).toBeLessThan(koi.length * 0.2)
    expect(head).toBeLessThan(tail / 6)
  })

  it("finds places along and across a posed fish", () => {
    const koi = makeKoi(2, 260, 0, { x: 400, y: 300 }, 0)
    koi.effort = 0
    const posed = pose(koi, makePose())
    const nose = place(posed, 0, 0, { x: 0, y: 0 })
    expect(nose.x).toBeCloseTo(400, 3)
    expect(nose.y).toBeCloseTo(300, 3)
    const right = place(posed, 0.3, 10, { x: 0, y: 0 })
    const left = place(posed, 0.3, -10, { x: 0, y: 0 })
    expect(Math.hypot(right.x - left.x, right.y - left.y)).toBeCloseTo(20, 1)
  })
})

describe("swimming", () => {
  it("stays in or near the pond for as long as the chat is empty", () => {
    for (const seed of [1, 2, 3, 4]) {
      const water = pond()
      const fish = stock(water, seed * 101)
      let furthest = 0
      swim(fish, water, 240, () => {
        for (const koi of fish) {
          const out = distanceToRect(koi.joints[0]!, koi.joints[1]!, { left: 0, top: 0, right: water.width, bottom: water.height })
          furthest = Math.max(furthest, out / koi.length)
        }
      })
      // Off the edge by a length and a half at the most (it comes round in a wide circle), and then back.
      expect(furthest).toBeLessThan(1.6)
      expect(fish.some((koi) => !isGone(koi, water))).toBe(true)
    }
  })

  it("chooses nowhere to go under the words or the message box", () => {
    const water = pond()
    const cover = { left: 400, top: 250, right: 1070, bottom: 600 }
    water.covered = [cover]
    const fish = stock(water, 11)
    let under = 0
    let goals = 0
    swim(fish, water, 240, (time) => {
      // Where a fish is first headed is simply straight on; it has chosen for itself within half a minute.
      if (time < 31) return
      for (const koi of fish) {
        if (koi.outbound) continue
        goals++
        if (distanceToRect(koi.goal.x, koi.goal.y, cover) < 1) under++
      }
    })
    expect(goals).toBeGreaterThan(1000)
    expect(under).toBe(0)
  })

  it("is slow, and never spins on the spot", () => {
    const water = pond()
    const fish = stock(water)
    let fastest = 0
    let turned = 0
    swim(fish, water, 60, () => {
      for (const koi of fish) {
        fastest = Math.max(fastest, koi.speed / koi.length)
        turned = Math.max(turned, Math.abs(koi.turn))
      }
    })
    // Under half its own length a second, and a full turn takes most of ten seconds.
    expect(fastest).toBeLessThan(0.5)
    expect(turned).toBeLessThan(1.3)
  })

  it("covers the water, not one corner of it", () => {
    const water = pond()
    const fish = stock(water)
    const seen = new Set<number>()
    swim(fish, water, 300, () => {
      for (const koi of fish) {
        const col = Math.floor((koi.joints[0]! / water.width) * 3)
        const row = Math.floor((koi.joints[1]! / water.height) * 2)
        if (col >= 0 && col < 3 && row >= 0 && row < 2) seen.add(row * 3 + col)
      }
    })
    expect(seen.size).toBe(6)
  })

  it("shies from the pointer close by", () => {
    const water = pond()
    const koi = makeKoi(4, 280, 0, { x: 300, y: 600 }, 0)
    koi.goal = { x: 1200, y: 600 }
    // The pointer sits just ahead and a little to one side of where it is going.
    water.pointer = { x: 460, y: 615 }
    let nearest = Infinity
    swim([koi], water, 6, () => {
      nearest = Math.min(nearest, Math.hypot(koi.joints[0]! - 460, koi.joints[1]! - 615))
    })
    expect(nearest).toBeGreaterThan(45)
  })

  it("darts along the edge, not out of the water, and is back in sight soon after", () => {
    for (const seed of [3, 4, 5, 6]) {
      const water = pond()
      water.box = { left: 375, top: 290, right: 1098, bottom: 380 }
      // Under the message box and close to the foot of the pond, so straight away from the box is straight out.
      const koi = makeKoi(seed, 360, 0, { x: 700, y: 760 }, 0.3)
      swim([koi], water, 1)
      startle(koi, water)
      let furthest = 0
      swim([koi], water, 6, () => {
        furthest = Math.max(furthest, distanceToRect(koi.joints[0]!, koi.joints[1]!, { left: 0, top: 0, right: water.width, bottom: water.height }))
      })
      expect(furthest).toBeLessThan(koi.length * 0.35)
      expect(isGone(koi, water)).toBe(false)
    }
  })

  it("holds two small fish in the column beside the editor", () => {
    const narrow = school(420, 800)
    expect(narrow).toHaveLength(2)
    for (const berth of narrow) expect(berth.length).toBeLessThan(420 * 0.7)
    const wide = school(1468, 818)
    expect(wide).toHaveLength(3)
    expect(wide[0]!.length).toBeGreaterThan(wide[1]!.length)
    expect(wide[1]!.length).toBeGreaterThan(wide[2]!.length)
    expect(school(0, 0)).toHaveLength(0)
    expect(school(1468, 818, 0.5)[0]!.length).toBeCloseTo(wide[0]!.length / 2, 5)
  })
})

describe("a tap on the water", () => {
  it("sends a fish darting away from the message box, then lets it calm", () => {
    const water = pond()
    const box = water.box!
    const koi = makeKoi(8, 300, 0, { x: box.left - 60, y: box.bottom + 70 }, -0.6)
    swim([koi], water, 0.5)
    const before = distanceToRect(koi.joints[0]!, koi.joints[1]!, box)
    const cruise = koi.speed
    startle(koi, water)
    expect(koi.fear).toBeGreaterThan(0.8)
    let fastest = 0
    swim([koi], water, 1, () => (fastest = Math.max(fastest, koi.speed)))
    expect(fastest).toBeGreaterThan(cruise * 3)
    expect(distanceToRect(koi.joints[0]!, koi.joints[1]!, box)).toBeGreaterThan(before + 80)
    swim([koi], water, 2.5)
    expect(koi.fear).toBe(0)
    expect(koi.speed).toBeLessThan(koi.cruise * 1.3)
  })

  it("is felt less far from the box", () => {
    const water = pond()
    const near = makeKoi(1, 250, 0, { x: water.box!.left - 40, y: water.box!.top }, 0)
    const far = makeKoi(1, 250, 0, { x: 30, y: 30 }, 0)
    startle(near, water)
    startle(far, water)
    expect(near.fear).toBeGreaterThan(far.fear)
    expect(far.fear).toBeGreaterThan(0.2)
  })

  it("only makes a fish that is already keeping away flinch", () => {
    const water = pond()
    const koi = makeKoi(8, 300, 0, { x: water.box!.left - 60, y: water.box!.bottom + 70 }, 0)
    startle(koi, water)
    swim([koi], water, 1.5)
    startle(koi, water)
    expect(koi.fear).toBeLessThan(0.3)
  })

  it("keeps a wary fish clear of the box, and lets it drift back afterwards", () => {
    const water = pond()
    const box = water.box!
    const koi = makeKoi(8, 300, 0, { x: box.left - 60, y: box.bottom + 70 }, 0)
    startle(koi, water)
    expect(distanceToRect(koi.goal.x, koi.goal.y, box)).toBeGreaterThan(200)
    swim([koi], water, 6)
    expect(koi.wary).toBe(0)
  })
})

describe("leaving", () => {
  it("has every fish off the edge in about a second, wherever it was", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const water = pond()
      const fish = stock(water, seed * 37)
      swim(fish, water, seed * 7)
      for (const koi of fish) leave(koi, water)
      let gone = Infinity
      swim(fish, water, 2, (time) => {
        if (gone === Infinity && fish.every((koi) => isGone(koi, water, koi.length * 0.34))) gone = time
      })
      expect(gone).toBeLessThan(1.45)
    }
  })

  it("comes back in from the edge when the chat is empty again", () => {
    const water = pond()
    const koi = makeKoi(3, 300, 0, { x: 700, y: 400 }, 0)
    leave(koi, water)
    swim([koi], water, 2)
    expect(isGone(koi, water)).toBe(true)
    enter(koi, water, { x: 300, y: 500 })
    expect(koi.leaving).toBe(false)
    swim([koi], water, 8)
    expect(isGone(koi, water)).toBe(false)
    expect(Math.hypot(koi.joints[0]! - 300, koi.joints[1]! - 500)).toBeLessThan(700)
  })

  it("turns back if it had not gone yet", () => {
    const water = pond()
    const koi = makeKoi(3, 300, 0, { x: 700, y: 400 }, 0)
    leave(koi, water)
    swim([koi], water, 0.2)
    comeBack(koi, water, { x: 700, y: 400 })
    expect(koi.leaving).toBe(false)
    swim([koi], water, 6)
    expect(isGone(koi, water)).toBe(false)
  })
})

describe("fins", () => {
  it("fold back when the fish darts", () => {
    const koi = makeKoi(1, 300, 0, { x: 0, y: 0 }, 0)
    koi.turn = 0
    koi.phase = 0
    const calm = finAngle(koi, 1)
    koi.speed = koi.cruise * 5
    expect(finAngle(koi, 1)).toBeLessThan(calm - 0.3)
  })

  it("open when it eases off, and are always swept back", () => {
    const koi = makeKoi(1, 300, 0, { x: 0, y: 0 }, 0)
    koi.turn = 0
    koi.phase = 0
    const calm = finAngle(koi, 1)
    koi.speed = koi.cruise * 0.3
    expect(finAngle(koi, 1)).toBeGreaterThan(calm + 0.1)
    // Never straight out from the body, whatever it is doing.
    for (const turn of [-0.6, 0, 0.6]) {
      for (const pace of [0.1, 1, 4]) {
        for (let phase = 0; phase < 13; phase += 0.7) {
          koi.turn = turn
          koi.speed = koi.cruise * pace
          koi.phase = phase
          for (const side of [1, -1] as const) {
            expect(finAngle(koi, side)).toBeGreaterThan(0.1)
            expect(finAngle(koi, side)).toBeLessThan(1)
          }
        }
      }
    }
  })

  it("hold out the one inside a turn", () => {
    const koi = makeKoi(1, 300, 0, { x: 0, y: 0 }, 0)
    koi.phase = 0
    koi.turn = 0.5
    expect(finAngle(koi, 1)).toBeGreaterThan(finAngle(koi, -1))
  })
})

describe("the glass round the words", () => {
  const pane = { rect: { left: 100, top: 100, right: 300, bottom: 160 }, radius: 12, least: 0.15, reach: 40 }

  it("is clear in open water and thinnest at the glass", () => {
    expect(clarity(600, 600, [pane])).toBe(1)
    expect(clarity(200, 130, [pane])).toBeCloseTo(0.15, 5)
    expect(clarity(200, 200, [pane])).toBe(1)
  })

  it("thins out without an edge", () => {
    let before = clarity(200, 160, [pane])
    for (let y = 161; y <= 205; y++) {
      const here = clarity(200, y, [pane])
      expect(here).toBeGreaterThanOrEqual(before)
      expect(here - before).toBeLessThan(0.06)
      before = here
    }
  })

  it("takes the thinnest of several panes", () => {
    const other = { rect: { left: 280, top: 100, right: 500, bottom: 160 }, radius: 12, least: 0.4, reach: 40 }
    expect(clarity(290, 130, [pane, other])).toBeCloseTo(0.15, 5)
    expect(clarity(400, 130, [pane, other])).toBeCloseTo(0.4, 5)
  })
})

/** A fish lying straight, head to the right, and how it is posed. */
function lying(coat: number, seed = 3, length = 300, at = { x: 520, y: 300 }): { koi: Koi; posed: Pose } {
  const koi = makeKoi(seed, length, coat, at, 0)
  const segment = length / (JOINTS - 1)
  for (let i = 0; i < JOINTS; i++) {
    koi.joints[i * 2] = at.x - i * segment
    koi.joints[i * 2 + 1] = at.y
  }
  koi.effort = 0
  return { koi, posed: pose(koi, makePose()) }
}

const PITCH = 4.5
const SCREEN = { left: 0, top: 0, pitch: PITCH }

/** The ink at the dot over a place on a fish. */
function inkAt(plate: Plate, posed: Pose, s: number, offset: number): number {
  const at = place(posed, s, offset, { x: 0, y: 0 })
  return plate.ink[Math.floor(at.y / PITCH) * plate.cols + Math.floor(at.x / PITCH)]!
}

describe("the tone of a back", () => {
  it("is strongest along the spine and falls off to the flank by day, and catches the light there at night", () => {
    const { koi } = lying(1)
    const half = halfWidth(0.68) * koi.length
    for (const coat of [COATS[1]!.paper, COATS[1]!.night]) {
      let before = backTone(koi, coat, 0.68, 0, half, PITCH)
      for (let u = 0.1; u <= 0.8; u += 0.1) {
        const here = backTone(koi, coat, 0.68, u * half, half, PITCH)
        expect(here).toBeLessThan(before)
        before = here
      }
      expect(backTone(koi, coat, 0.68, 0, half, PITCH)).toBeGreaterThan(backTone(koi, coat, 0.68, 0.8 * half, half, PITCH) * 1.5)
      // And the same on both sides.
      expect(backTone(koi, coat, 0.68, -0.5 * half, half, PITCH)).toBeCloseTo(backTone(koi, coat, 0.68, 0.5 * half, half, PITCH), 5)
    }
  })

  it("prints a mark dark by day and leaves it dim at night", () => {
    const { koi } = lying(0, 4)
    let marked: { s: number; u: number } | null = null
    let bare: { s: number; u: number } | null = null
    for (let s = 0.25; s < 0.6 && !(marked && bare); s += 0.01) {
      const mark = markAt(koi, s / BODY_END, 0.5)
      if (mark > 0.95) marked ??= { s, u: 0.5 }
      if (mark < 0.01) bare ??= { s, u: 0.5 }
    }
    expect(marked).not.toBeNull()
    expect(bare).not.toBeNull()
    const tone = (paper: boolean, at: { s: number; u: number }): number => {
      const half = halfWidth(at.s) * koi.length
      return backTone(koi, coatOf(koi, paper), at.s, at.u * half, half, PITCH)
    }
    expect(tone(true, marked!)).toBeGreaterThan(tone(true, bare!) + 0.3)
    expect(tone(false, marked!)).toBeLessThan(tone(false, bare!))
  })

  it("gives the head two eyes, one each side", () => {
    const { koi } = lying(1)
    for (const paper of [true, false]) {
      const coat = coatOf(koi, paper)
      for (const side of [1, -1]) {
        // The place on this side of the head that is least like the head round it.
        let odd = 0
        for (let s = 0.04; s <= 0.09; s += 0.004) {
          const half = halfWidth(s) * koi.length
          for (let u = 0.4; u <= 0.95; u += 0.05) {
            const here = backTone(koi, coat, s, side * u * half, half, PITCH)
            const beside = backTone(koi, coat, s + 0.05, side * u * halfWidth(s + 0.05) * koi.length, halfWidth(s + 0.05) * koi.length, PITCH)
            odd = Math.max(odd, Math.abs(here - beside))
          }
        }
        expect(odd).toBeGreaterThan(0.25)
      }
    }
  })
})

describe("painting a fish", () => {
  it("puts a whole fish on the plate, inside the box it says it touched", () => {
    for (const coat of [0, 1, 2]) {
      const { koi, posed } = lying(coat)
      const plate = makePlate(180, 140)
      const box = paint(plate, koi, posed, SCREEN, coatOf(koi, true))!
      expect(box).not.toBeNull()
      const room = boundsOf(posed, koi.length * FIN_ROOM)
      expect(box.left * PITCH).toBeGreaterThanOrEqual(room.left - PITCH)
      expect(box.right * PITCH).toBeLessThanOrEqual(room.right + PITCH)
      expect(box.top * PITCH).toBeGreaterThanOrEqual(room.top - PITCH)
      expect(box.bottom * PITCH).toBeLessThanOrEqual(room.bottom + PITCH)
      let inked = 0
      for (let row = 0; row < plate.rows; row++) {
        for (let col = 0; col < plate.cols; col++) {
          const at = row * plate.cols + col
          expect(plate.ink[at]).toBeGreaterThanOrEqual(0)
          expect(plate.ink[at]).toBeLessThanOrEqual(1)
          if (plate.ink[at]! <= 0) continue
          inked++
          expect(col).toBeGreaterThanOrEqual(box.left)
          expect(col).toBeLessThan(box.right)
          expect(row).toBeGreaterThanOrEqual(box.top)
          expect(row).toBeLessThan(box.bottom)
        }
      }
      // A fish this long is several hundred dots.
      expect(inked).toBeGreaterThan(500)
    }
  })

  it("paints nothing for a fish that is off the plate", () => {
    const { koi, posed } = lying(0, 3, 300, { x: 5000, y: 5000 })
    const plate = makePlate(60, 40)
    expect(paint(plate, koi, posed, SCREEN, coatOf(koi, true))).toBeNull()
    expect(plate.ink.every((value) => value === 0)).toBe(true)
  })

  it("thins the tail towards its hem, and forks it", () => {
    const { koi, posed } = lying(1)
    const plate = makePlate(180, 140)
    paint(plate, koi, posed, SCREEN, coatOf(koi, true))
    const out = 0.04 * koi.length
    const root = inkAt(plate, posed, 0.82, out)
    const hem = inkAt(plate, posed, 0.94, out)
    expect(root).toBeGreaterThan(0.2)
    expect(hem).toBeGreaterThan(0.05)
    expect(hem).toBeLessThan(root * 0.85)
    // Paler than the body it comes from.
    expect(root).toBeLessThan(inkAt(plate, posed, 0.5, 0) * 0.7)
    // The lobes run on past the middle of the hem: that is the fork.
    expect(inkAt(plate, posed, 0.965, 0.07 * koi.length)).toBeGreaterThan(inkAt(plate, posed, 0.965, 0) + 0.05)
  })

  it("lays the breast fins out past the flank, pale, with water between fin and body", () => {
    const { koi, posed } = lying(1)
    koi.speed = koi.cruise * 0.3
    const plate = makePlate(180, 140)
    paint(plate, koi, posed, SCREEN, coatOf(koi, true))
    for (const side of [1, -1]) {
      // Look across the fish a little behind where the fins are rooted: body, then a gap or a thinning, then fin.
      let fin = 0
      for (let out = 1.25; out <= 2.4; out += 0.05) fin = Math.max(fin, inkAt(plate, posed, 0.32, side * out * halfWidth(0.32) * koi.length))
      expect(fin).toBeGreaterThan(0.15)
      expect(fin).toBeLessThan(inkAt(plate, posed, 0.32, 0) * 0.7)
      // Far out there is nothing.
      expect(inkAt(plate, posed, 0.32, side * 0.29 * koi.length)).toBe(0)
    }
  })

  it("folds the fins away when the fish darts", () => {
    const reach = (pace: number): number => {
      const { koi, posed } = lying(1)
      koi.speed = koi.cruise * pace
      const plate = makePlate(180, 140)
      paint(plate, koi, posed, SCREEN, coatOf(koi, true))
      // How far from the spine there is still ink, across the fish behind the fins' roots.
      let far = 0
      for (let out = 0; out <= 0.3; out += 0.005) if (inkAt(plate, posed, 0.3, out * koi.length) > 0.05) far = out
      return far
    }
    expect(reach(5)).toBeLessThan(reach(0.3) - 0.03)
  })

  it("prints a fish under glass fainter all over", () => {
    const whole = makePlate(180, 140)
    const faint = makePlate(180, 140)
    const { koi, posed } = lying(0)
    paint(whole, koi, posed, SCREEN, coatOf(koi, true))
    paint(faint, koi, posed, SCREEN, coatOf(koi, true), 0.5)
    for (let i = 0; i < whole.ink.length; i++) expect(faint.ink[i]).toBeCloseTo(whole.ink[i]! * 0.5, 5)
  })

  it("changes a little when the fish moves a little: nothing shimmers", () => {
    const sum = (plate: Plate): number => plate.ink.reduce((total, value) => total + value, 0)
    let before: Plate | null = null
    for (let step = 0; step <= 12; step++) {
      const { koi, posed } = lying(0, 3, 300, { x: 520 + step * 0.4, y: 300 + step * 0.25 })
      const plate = makePlate(180, 140)
      paint(plate, koi, posed, SCREEN, coatOf(koi, true))
      if (before) {
        expect(Math.abs(sum(plate) - sum(before)) / sum(before)).toBeLessThan(0.01)
        let most = 0
        for (let i = 0; i < plate.ink.length; i++) most = Math.max(most, Math.abs(plate.ink[i]! - before.ink[i]!))
        // Under half a pixel of travel: no dot jumps from empty to full.
        expect(most).toBeLessThan(0.3)
      }
      before = plate
    }
  })

  it("clears a little water round a fish that lies over another, so the two read apart", () => {
    const under = lying(1, 3, 300, { x: 520, y: 300 })
    const over = makeKoi(8, 240, 1, { x: 380, y: 180 }, Math.PI / 2)
    const segment = over.length / (JOINTS - 1)
    for (let i = 0; i < JOINTS; i++) {
      over.joints[i * 2] = 380
      over.joints[i * 2 + 1] = 400 - i * segment
    }
    over.effort = 0
    const posed = pose(over, makePose())
    const coat = coatOf(under.koi, true)

    const alone = makePlate(180, 140)
    paint(alone, under.koi, under.posed, SCREEN, coat)
    const plain = makePlate(180, 140)
    paint(plain, under.koi, under.posed, SCREEN, coat)
    paint(plain, over, posed, SCREEN, coat, 1, false)
    const moated = makePlate(180, 140)
    paint(moated, under.koi, under.posed, SCREEN, coat)
    paint(moated, over, posed, SCREEN, coat, 1, true)

    // Just off the upper fish's flank, where it crosses the lower one's back.
    const s = 0.4
    const beside = halfWidth(s) * over.length + 1.3 * PITCH
    for (const side of [1, -1]) {
      const was = inkAt(alone, posed, s, side * beside)
      expect(was).toBeGreaterThan(0.3)
      expect(inkAt(plain, posed, s, side * beside)).toBeCloseTo(was, 5)
      expect(inkAt(moated, posed, s, side * beside)).toBeLessThan(was * 0.5)
    }
    // Well away from it the lower fish is untouched, and the upper fish itself is the same either way.
    expect(inkAt(moated, under.posed, 0.1, 0)).toBeCloseTo(inkAt(alone, under.posed, 0.1, 0), 5)
    expect(inkAt(moated, posed, s, 0)).toBeCloseTo(inkAt(plain, posed, s, 0), 5)
  })
})

describe("a fish under glass", () => {
  it("is as sunk as the share of its body that is hidden", () => {
    const { posed } = lying(0)
    expect(sunk(posed, () => 1)).toBe(0)
    expect(sunk(posed, () => 0.1)).toBeCloseTo(1, 5)
    // Glass over the front half of it.
    const half = sunk(posed, (x) => (x > 520 - 111 ? 0.1 : 1))
    expect(half).toBeGreaterThan(0.35)
    expect(half).toBeLessThan(0.65)
  })

  it("keeps all its ink in open water and fades as a whole the more of it is under", () => {
    expect(showing(0)).toBe(1)
    expect(showing(0.2)).toBe(1)
    let before = 1
    for (let under = 0; under <= 1; under += 0.05) {
      const here = showing(under)
      expect(here).toBeLessThanOrEqual(before)
      expect(here).toBeGreaterThanOrEqual(0.5 - 1e-9)
      before = here
    }
    expect(showing(1)).toBeCloseTo(0.5, 5)
  })
})
