/**
 * The koi behind an empty chat (`components/art/Koi.tsx`). First the fish
 * with no screen: a spine of joints dragged after a head that wanders, the
 * wave that travels down it as it swims, and how it answers a tap on the
 * water, the pointer and the end of the empty chat. Then the drawing: a koi
 * seen from above, worked out as tone for each dot from where the dot lies
 * along the spine and how far off it (`backTone`, `paint`), with its marks
 * (`marksFor`), its fins and its tail as fans, and its two coats, one for
 * paper and one for the dark (`COATS`). Everything is in CSS pixels and
 * seconds, measured from the top left of the pond (the chat panel's body),
 * and a fish is fixed by its seed: where it swims by one run of numbers, how
 * it is marked by another, so that one can be changed without the other.
 */

const TURN = Math.PI * 2

/** Numbers from 0 up to 1, the same run for the same seed. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A seed from a piece of text, so that a project keeps its own fish. */
export function seedOf(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return hash >>> 0
}

export interface Point {
  x: number
  y: number
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** The water the fish are in. */
export interface Pond {
  width: number
  height: number
  /** The message box: where a tap on the water comes from. */
  box: Rect | null
  /** The pointer, while it is over the window. */
  pointer: Point | null
  /**
   * What lies over the water: the words, the message box, the ideas. A fish
   * swims under them on its way but chooses nowhere beneath them to go, so
   * it spends its time where it can be seen.
   */
  covered?: readonly Rect[]
  /**
   * Where the fish keep to: the middle of their water and how far from it
   * they roam each way, all as shares of the pond. They still pass through
   * the rest on the way in and out.
   */
  home: { x: number; y: number; rx: number; ry: number }
}

/** A pond narrower than this is the chat beside the editor: fewer fish, and a finer screen (`--koi-pitch-narrow`). */
export const NARROW = 620

/** A fish is this many joints from nose to the tips of its tail. */
export const JOINTS = 14
/** Where the body ends and the tail fin begins, as a share of the whole length. */
export const BODY_END = 0.74

/*
 * How they move. Each of these is one choice.
 */
/** The slowest a fish cruises, and how much faster for each pixel of its length: big fish are slow for their size. */
const CRUISE = 30
const CRUISE_PER_LENGTH = 0.085
/** How quickly a calm fish can come round, in radians a second, and one that is darting. */
const CALM_TURN = 0.5
const DART_TURN = 7
/**
 * The tightest circle a calm fish swims, as a share of its length, and one
 * shying from the pointer. Without this a slow fish asked to turn curls into
 * a ring.
 */
const TIGHTEST = 0.62
const TIGHTEST_SHY = 0.25
const TIGHTEST_EDGE = 0.42
/** How far ahead of its nose a fish looks for the edge of the pond, in its own lengths, and how hard it turns from it. */
const EDGE_AHEAD = 0.85
const EDGE_TURN = 1.6
/** How far a calm fish strays from the straight line to where it is going, in radians a second. */
const MEANDER = 0.26
/** A startled fish is this many times faster than its cruise at the first instant. */
const DART = 6.5
/** How long a fright lasts (it dies away by this much each time), and how long the fish then keeps its distance. */
const FRIGHT = 0.42
const WARY = 4.5
/** A tap is felt in full beside the box and less far from it, down to this share at `TAP_REACH` and beyond. */
const TAP_REACH = 640
const TAP_LEAST = 0.3
/** A fish that is already keeping away answers further taps only this much: someone typing is not a storm. */
const TAP_AGAIN = 0.22
/** A wary fish picks nowhere to go within this of the box. */
const BERTH = 210
/** Closer than this the pointer is something to shy from; out to `CURIOUS` it is something to drift towards. */
const SHY = 170
const CURIOUS = 380
/** How strongly: both are small against a turn towards where the fish is going, so it never chases. */
const SHY_TURN = 2.6
const CURIOUS_TURN = 0.2
/** Fish begin to steer round one another at this share of their two lengths together. */
const APART = 0.46
/** How much of its speed a fish gives up when another lies right across its way. */
const GIVE_WAY = 0.7
/** The share of trips a fish is willing to make under the words, the message box or the ideas. */
const CROSSINGS = 0.3
/** The share of trips that go off the edge of the pond, so the fish come and go. */
const TRIPS_OUT = 0.2
/** The longest a fish keeps one place to go before choosing another. */
const PATIENCE = 30
/** How far a joint may bend against the one before it: least behind the head, most near the tail. */
const BEND_HEAD = 0.1
const BEND_TAIL = 0.34
/** The swim wave: how far the tail tip swings at an easy cruise (a share of the length), and how many waves lie along the fish. */
const SWING = 0.11
const WAVES = 0.85
/** How often the tail beats when the fish hangs still, and how much more for each length a second it makes. */
const BEAT = 0.38
const BEAT_PER_SPEED = 1.25
/** Leaving: every fish is off the edge in about this long. */
const LEAVE_SECONDS = 0.85

export interface Koi {
  /** Nose to tail tips. */
  length: number
  /** The joints as they are dragged, head first: x and y of each. The swim wave is not in these (`pose` adds it). */
  joints: Float32Array
  /** The way the head points, and how fast that is changing. */
  heading: number
  turn: number
  speed: number
  cruise: number
  /** Where the swim wave is, and how hard the fish is swimming (1 is an easy cruise). */
  phase: number
  effort: number
  /** Where it is going now, how long it has been going there, and whether that is off the edge. */
  goal: Point
  goalAge: number
  outbound: boolean
  /** How frightened it is, 0 to 1, the way it flees, and how much longer it keeps its distance. */
  fear: number
  away: number
  wary: number
  /** It is on its way out for good (`leave`), at this speed. */
  leaving: boolean
  exitSpeed: number
  /** Its own time, and the two slow rhythms it meanders by. */
  clock: number
  sway: [number, number, number, number]
  /** Which coat it wears, and the marks on its back (`marksFor`). */
  coat: number
  marks: Float32Array
  random: () => number
}

function clamp(value: number, least: number, most: number): number {
  return value < least ? least : value > most ? most : value
}

/** The short way round from `from` to `to`, between -π and π. */
export function turnTo(from: number, to: number): number {
  let diff = (to - from) % TURN
  if (diff > Math.PI) diff -= TURN
  else if (diff < -Math.PI) diff += TURN
  return diff
}

/** How strongly something `distance` away is felt: 1 at the spot, 0 from `reach` outwards, soft at both ends. */
function nearness(distance: number, reach: number): number {
  if (reach <= 0 || distance >= reach) return 0
  const t = 1 - Math.max(0, distance) / reach
  return t * t * (3 - 2 * t)
}

/**
 * Half the width of a koi's body at `s` along it, as a share of its length:
 * a rounded snout, broadest a third of the way back, then a long taper to
 * the narrow root of the tail. Past `BODY_END` it is the tail fin's spine.
 */
const PROFILE: [number, number][] = [
  [0, 0],
  [0.012, 0.024],
  [0.04, 0.046],
  [0.085, 0.066],
  [0.15, 0.082],
  [0.24, 0.091],
  [0.33, 0.091],
  [0.43, 0.082],
  [0.53, 0.067],
  [0.62, 0.049],
  [0.69, 0.033],
  [BODY_END, 0.021],
  [1, 0.012],
]
export function halfWidth(s: number): number {
  const at = clamp(s, 0, 1)
  for (let i = 1; i < PROFILE.length; i++) {
    const [s1, w1] = PROFILE[i]!
    if (at <= s1) {
      const [s0, w0] = PROFILE[i - 1]!
      const t = (at - s0) / (s1 - s0)
      // Eased between the measured widths, so the flank has no corners.
      const ease = t * t * (3 - 2 * t)
      return w0 + (w1 - w0) * (i === 1 ? Math.sqrt(t) : ease)
    }
  }
  return 0
}

/**
 * Half the spread of the tail fin at `s` (from `BODY_END` to 1), as a share
 * of the length: it opens from the root of the tail into a soft fan.
 */
export function tailSpread(s: number): number {
  const t = clamp((s - BODY_END) / (1 - BODY_END), 0, 1)
  return 0.021 + 0.086 * Math.pow(t, 0.72)
}

/**
 * The marks on a fish's back are a small picture laid along it: `MARKS_ALONG`
 * samples from the nose to where the tail begins, `MARKS_ACROSS` from one
 * flank to the other, each saying how much of a mark is there, 0 to 1. It is
 * made once from the fish's seed and bends with the fish.
 */
export const MARKS_ALONG = 72
export const MARKS_ACROSS = 20

/**
 * How a coat is marked. Marks are not spots put on a fish: they are one band
 * of colour down the back that is broken into steps, each step reaching
 * further over one flank than the other, which is how a kohaku is marked.
 * `share` is how much of the back they cover, `steps` how many lie along
 * the back, `reach` how quickly a step widens from its ends (high gives
 * steps that go from flank to flank), `uneven` how much its two sides
 * differ, `stray` how far its middle wanders from the spine, and `cap` how
 * often there is a round mark on the head as well.
 */
interface Marking {
  share: number
  steps: number
  reach: number
  uneven: number
  stray: number
  cap: number
}

/**
 * The three coats. 0 is pale with broad steps of ink; 1 is one quiet tone
 * with no marks at all; 2 is pale with a few narrow flecks. None has two
 * great saddles: that is a killer whale.
 */
const MARKINGS: (Marking | null)[] = [
  { share: 0.3, steps: 4.2, reach: 6, uneven: 1.5, stray: 0.3, cap: 0.25 },
  null,
  { share: 0.16, steps: 5.6, reach: 3.6, uneven: 1.2, stray: 0.55, cap: 0.25 },
]

/** How soft the edge of a mark is, as a share of the body's half width, and how much a fine cloud roughens it. */
const MARK_SOFT = 0.2
const MARK_ROUGH = 0.6
const MARK_COARSE = 0.7
const MARK_THIN = 0.14

/** A grid of numbers from 0 to 1 to draw a cloud from. */
function grain(random: () => number, cols: number, rows: number): { cols: number; rows: number; values: Float32Array } {
  const values = new Float32Array(cols * rows)
  for (let i = 0; i < values.length; i++) values[i] = random()
  return { cols, rows, values }
}

/** The cloud at a place: the grid's numbers, eased between, so it has no corners. */
function cloud(grid: { cols: number; rows: number; values: Float32Array }, x: number, y: number): number {
  const cx = clamp(x, 0, grid.cols - 1.001)
  const cy = clamp(y, 0, grid.rows - 1.001)
  const i = Math.floor(cx)
  const j = Math.floor(cy)
  let tx = cx - i
  let ty = cy - j
  tx = tx * tx * (3 - 2 * tx)
  ty = ty * ty * (3 - 2 * ty)
  const at = j * grid.cols + i
  const top = grid.values[at]! + (grid.values[at + 1]! - grid.values[at]!) * tx
  const bottom = grid.values[at + grid.cols]! + (grid.values[at + grid.cols + 1]! - grid.values[at + grid.cols]!) * tx
  return top + (bottom - top) * ty
}

/**
 * The marks of a coat as a picture. The band's two edges are each drawn from
 * a cloud of their own, so the steps are irregular and no two fish alike, and
 * where both edges fall inside the band there is a gap. The edge is a few
 * dots of in-between, never a line. How wide the band runs is settled last,
 * so that every fish gets its coat's share of marks: none bare, none all mark.
 */
function marksFor(coat: number, random: () => number): Float32Array {
  const marks = new Float32Array(MARKS_ALONG * MARKS_ACROSS)
  const marking = MARKINGS[coat % MARKINGS.length]
  if (!marking) return marks
  const middle = grain(random, 8, 2)
  const steps = marking.steps * (0.8 + 0.4 * random())
  const there = grain(random, Math.ceil(steps) + 3, 2)
  // A step, then a gap, then a step: the band is broken into islands however the numbers fall.
  const parity = random() < 0.5 ? 0 : 1
  for (let k = 0; k < there.cols; k++) {
    const value = (k + parity) % 2 ? 0.6 + 0.4 * there.values[k]! : 0.4 * there.values[k]!
    there.values[k] = value
    there.values[k + there.cols] = value
  }
  const one = grain(random, 9, 2)
  const other = grain(random, 9, 2)
  const fine = grain(random, 26, 8)
  const coarse = grain(random, 9, 4)
  // One side's steps begin a little behind the other's, so a step ends on a slant and not straight across.
  const slant = (random() - 0.5) * 0.7
  const cap = random() < marking.cap ? { s: 0.15 + (random() - 0.5) * 0.02, u: (random() - 0.5) * 0.2 } : null

  const fill = (gap: number): number => {
    let total = 0
    for (let i = 0; i < MARKS_ALONG; i++) {
      const s = (i + 0.5) / MARKS_ALONG
      // None on the head (but for the cap) or where the body narrows to the tail.
      const lip = 1 - clamp((s - 0.2) / 0.08, 0, 1)
      const root = clamp((s - 0.84) / 0.1, 0, 1)
      const less = 3 * (lip * lip + root * root)
      const centre = marking.stray * (cloud(middle, s * 6, 0.5) * 2 - 1)
      const at = 1 + s * steps
      const left = centre - marking.reach * (cloud(there, at - slant, 0.5) - gap) + less - marking.uneven * (cloud(one, s * 7, 0.5) - 0.5)
      const right = centre + marking.reach * (cloud(there, at + slant, 0.5) - gap) - less + marking.uneven * (cloud(other, s * 7, 0.5) - 0.5)
      for (let j = 0; j < MARKS_ACROSS; j++) {
        const v = (j + 0.5) / MARKS_ACROSS
        const u = v * 2 - 1
        // Less a little, so a step too thin to be a step is no mark at all and not a thread.
        let height = Math.min(u - left, right - u) - MARK_THIN
        if (cap) height = Math.max(height, 0.5 * (1 - Math.hypot((s - cap.s) / 0.04, (u - cap.u) / 0.36)))
        height += MARK_ROUGH * (cloud(fine, s * 24, v * 6) - 0.5) + MARK_COARSE * (cloud(coarse, s * 7, v * 2.5) - 0.5)
        const t = clamp(height / (2 * MARK_SOFT) + 0.5, 0, 1)
        total += marks[j * MARKS_ALONG + i] = t * t * (3 - 2 * t)
      }
    }
    return total / marks.length
  }
  // The wider the gaps, the less mark: find the gap that leaves the coat's share.
  let low = 0
  let high = 1
  for (let tries = 0; tries < 12; tries++) {
    const gap = (low + high) / 2
    if (fill(gap) > marking.share) low = gap
    else high = gap
  }
  fill((low + high) / 2)
  return marks
}

/** How much of a mark there is `s` along the body (0 at the nose, 1 where the tail begins) and `u` across it (-1 to 1). */
export function markAt(koi: Koi, s: number, u: number): number {
  const x = clamp(s * MARKS_ALONG - 0.5, 0, MARKS_ALONG - 1.001)
  const y = clamp((u * 0.5 + 0.5) * MARKS_ACROSS - 0.5, 0, MARKS_ACROSS - 1.001)
  const i = Math.floor(x)
  const j = Math.floor(y)
  const tx = x - i
  const ty = y - j
  const { marks } = koi
  const at = j * MARKS_ALONG + i
  const top = marks[at]! + (marks[at + 1]! - marks[at]!) * tx
  const bottom = marks[at + MARKS_ALONG]! + (marks[at + MARKS_ALONG + 1]! - marks[at + MARKS_ALONG]!) * tx
  return top + (bottom - top) * ty
}

/**
 * How many numbers a fish's first marks drew from its own generator: thirteen
 * for the three marks of the pale coats, five for the one mark of the middle
 * coat. `makeKoi` still draws them.
 */
const MARK_DRAWS = 13
const MARK_DRAWS_ONE = 5

/** How fast a fish of this length cruises. */
function cruiseFor(length: number): number {
  return CRUISE + CRUISE_PER_LENGTH * length
}

/**
 * A fish with its nose at `at`, pointing along `heading`, its body lying in a
 * slight curve behind it as if it had just come round.
 */
export function makeKoi(seed: number, length: number, coat: number, at: Point, heading: number): Koi {
  const random = seeded(seed)
  const joints = new Float32Array(JOINTS * 2)
  const segment = length / (JOINTS - 1)
  const curl = (random() - 0.5) * 0.14
  let angle = heading + Math.PI
  joints[0] = at.x
  joints[1] = at.y
  for (let i = 1; i < JOINTS; i++) {
    angle += curl
    joints[i * 2] = joints[i * 2 - 2]! + Math.cos(angle) * segment
    joints[i * 2 + 1] = joints[i * 2 - 1]! + Math.sin(angle) * segment
  }
  const cruise = cruiseFor(length) * (0.92 + random() * 0.16)
  const phase = random() * TURN
  const clock = random() * 100
  const sway: [number, number, number, number] = [
    0.19 + random() * 0.09,
    random() * TURN,
    0.43 + random() * 0.15,
    random() * TURN,
  ]
  // The marks have a generator of their own, so that redrawing a coat never
  // changes where a fish swims. The numbers the first marks took from the
  // fish's own are still taken here, for the same reason: every choice it
  // makes afterwards is the one it has always made.
  for (let i = coat === 1 ? MARK_DRAWS_ONE : MARK_DRAWS; i > 0; i--) random()
  return {
    length,
    joints,
    heading,
    turn: 0,
    speed: cruise,
    cruise,
    phase,
    effort: 1,
    goal: { x: at.x + Math.cos(heading) * length * 1.5, y: at.y + Math.sin(heading) * length * 1.5 },
    goalAge: 0,
    outbound: false,
    fear: 0,
    away: heading,
    wary: 0,
    leaving: false,
    exitSpeed: 0,
    clock,
    sway,
    coat,
    marks: marksFor(coat, seeded((seed ^ 0x9e3779b9) >>> 0)),
    random,
  }
}

/** Where a fish starts: its length, its coat, and its nose and heading as shares of the pond. */
export interface Berth {
  length: number
  coat: number
  x: number
  y: number
  heading: number
}

/**
 * The fish a pond of this size holds, and where they are when it is first
 * seen. A whole window has three of different sizes; the column beside the
 * editor has two small ones, kept above and below the words. `scale`
 * multiplies every length.
 */
export function school(width: number, height: number, scale = 1): Berth[] {
  if (width < 1 || height < 1) return []
  if (width < NARROW) {
    // Beside the editor the chat is a column. Two fish, small enough to turn round inside it and no smaller: below this they are marks, not fish.
    const unit = clamp(width, 300, NARROW) * scale
    return [
      { length: unit * 0.47, coat: 0, x: 0.3, y: 0.9, heading: 0.04 },
      { length: unit * 0.37, coat: 2, x: 0.74, y: 0.08, heading: Math.PI + 0.06 },
    ]
  }
  const unit = clamp(Math.sqrt(width * height) / 1130, 0.62, 1.3) * scale
  const fish: Berth[] = [
    { length: 400 * unit, coat: 0, x: 0.16, y: 0.82, heading: -0.1 },
    { length: 320 * unit, coat: 1, x: 0.88, y: 0.3, heading: Math.PI / 2 + 0.3 },
  ]
  if (width >= 900) fish.push({ length: 235 * unit, coat: 2, x: 0.6, y: 0.1, heading: 0.2 })
  return fish
}

/** Somewhere new to go. One trip in a few is off the edge, unless another fish is already out or this one is wary. */
function chooseGoal(koi: Koi, pond: Pond, others: readonly Koi[]): void {
  const random = koi.random
  const x = koi.joints[0]!
  const y = koi.joints[1]!
  const { home } = pond
  // Never two away at once: a fish goes off only while the others are well inside, so someone is always in the water.
  const isOut = (other: Koi): boolean => {
    const keep = Math.min(other.length * 0.45, pond.width * 0.25, pond.height * 0.25)
    const ox = other.joints[0]!
    const oy = other.joints[1]!
    return other.outbound || ox < keep || oy < keep || ox > pond.width - keep || oy > pond.height - keep
  }
  const mayLeave = koi.wary <= 0 && !others.some((other) => other !== koi && isOut(other))
  // Places to go keep this far inside the edges, so a fish turning round at one stays mostly in sight.
  const inX = Math.min(koi.length * 0.3, pond.width * 0.3)
  const inY = Math.min(koi.length * 0.3, pond.height * 0.3)
  const far = 0.32 * Math.min(pond.width, pond.height)
  let goal = { x: pond.width * home.x, y: pond.height * home.y }
  let out = false
  let settled = false
  // The last place tried that is not under the words, kept in case none of them will do.
  let spare: Point | null = null
  let spareOut = false
  const under = (gx: number, gy: number): boolean =>
    pond.covered?.some((rect) => distanceToRect(gx, gy, rect) < koi.length * 0.22) ?? false
  for (let tries = 0; tries < 24; tries++) {
    out = mayLeave && random() < TRIPS_OUT
    let gx: number
    let gy: number
    if (out) {
      // A point past one of the edges, far enough that most of the fish follows it out.
      const past = koi.length * 0.75
      const edge = Math.floor(random() * 4)
      if (edge < 2) {
        gx = edge === 0 ? -past : pond.width + past
        gy = pond.height * (0.1 + 0.8 * random())
      } else {
        gx = pond.width * (0.1 + 0.8 * random())
        gy = edge === 2 ? -past : pond.height + past
      }
    } else {
      gx = clamp(pond.width * (home.x + (random() * 2 - 1) * home.rx), inX, pond.width - inX)
      gy = clamp(pond.height * (home.y + (random() * 2 - 1) * home.ry), inY, pond.height - inY)
    }
    goal = { x: gx, y: gy }
    const covered = !out && under(gx, gy)
    if (!covered) {
      spare = goal
      spareOut = out
    }
    if (Math.hypot(gx - x, gy - y) < far) continue
    // Not where another is already headed: they share the water out.
    if (others.some((other) => other !== koi && Math.hypot(gx - other.goal.x, gy - other.goal.y) < far)) continue
    // Nor where another is now, nor anywhere that takes it through one.
    if (tries < 16 && others.some((other) => other !== koi && crosses(x, y, gx, gy, other))) continue
    if (koi.wary > 0 && pond.box && distanceToRect(gx, gy, pond.box) < BERTH) continue
    // After a fright it settles somewhere ahead of the way it fled. Coming about takes a big fish out of the pond.
    if (koi.wary > 0 && tries < 18 && Math.abs(turnTo(koi.away, Math.atan2(gy - y, gx - x))) > 1) continue
    if (covered) continue
    // Now and then it crosses under them; mostly it goes where the way is open.
    if (pond.covered && random() > CROSSINGS && hidden(x, y, gx, gy, pond.covered) > koi.length * 0.5) continue
    settled = true
    break
  }
  // With nowhere that would do, it takes the last place tried, but never one under the words.
  if (!settled && spare && !out && under(goal.x, goal.y)) {
    goal = spare
    out = spareOut
  }
  koi.goal = goal
  koi.goalAge = 0
  koi.outbound = out
}

/** Whether the straight way from one point to another passes close to the middle of a fish. */
function crosses(x0: number, y0: number, x1: number, y1: number, other: Koi): boolean {
  const mid = Math.floor(JOINTS / 2)
  const px = other.joints[mid * 2]! - x0
  const py = other.joints[mid * 2 + 1]! - y0
  const dx = x1 - x0
  const dy = y1 - y0
  const along = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(px - dx * along, py - dy * along) < other.length * 0.4
}

/** How much of the straight way from one point to another lies under any of these boxes, in pixels. */
function hidden(x0: number, y0: number, x1: number, y1: number, boxes: readonly Rect[]): number {
  const steps = 16
  let under = 0
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t
    if (boxes.some((box) => x > box.left && x < box.right && y > box.top && y < box.bottom)) under++
  }
  return (under / steps) * Math.hypot(x1 - x0, y1 - y0)
}

/** How far a point is from a box, 0 inside it. */
export function distanceToRect(x: number, y: number, rect: Rect): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right)
  const dy = Math.max(rect.top - y, 0, y - rect.bottom)
  return Math.hypot(dx, dy)
}

/**
 * Moves a fish on by `seconds`. It heads for where it is going by a wandering
 * line, shies from the pointer close by and leans towards it further off,
 * keeps a little apart from the others, and drags its body after its head.
 */
export function stepKoi(koi: Koi, seconds: number, pond: Pond, others: readonly Koi[] = []): void {
  const dt = clamp(seconds, 0, 0.05)
  if (dt <= 0) return
  const joints = koi.joints
  let x = joints[0]!
  let y = joints[1]!
  koi.clock += dt
  const fleeing = koi.leaving || koi.fear > 0.06

  let want = koi.away
  let lean = 0
  let hurry = 0
  let wait = 0
  let shyness = 0
  if (!fleeing) {
    koi.goalAge += dt
    const wasWary = koi.wary > 0
    koi.wary = Math.max(0, koi.wary - dt)
    const reached = Math.hypot(koi.goal.x - x, koi.goal.y - y) < Math.max(40, koi.length * 0.5)
    // Once the water has been quiet for a while it is free to drift back.
    if (reached || koi.goalAge > PATIENCE || (wasWary && koi.wary <= 0)) chooseGoal(koi, pond, others)
    want = Math.atan2(koi.goal.y - y, koi.goal.x - x)

    const [f1, p1, f2, p2] = koi.sway
    lean += MEANDER * (Math.sin(koi.clock * f1 * TURN + p1) + 0.6 * Math.sin(koi.clock * f2 * TURN + p2))

    if (pond.pointer) {
      const dx = pond.pointer.x - x
      const dy = pond.pointer.y - y
      const distance = Math.hypot(dx, dy)
      if (distance < CURIOUS) {
        // Which way round the pointer lies from where the fish is pointing.
        const side = Math.sign(turnTo(koi.heading, Math.atan2(dy, dx))) || 1
        const shy = nearness(distance, SHY)
        const curious = distance > SHY ? nearness(Math.abs(distance - (SHY + CURIOUS) / 2), (CURIOUS - SHY) / 2) : 0
        lean += side * (CURIOUS_TURN * curious - SHY_TURN * shy)
        hurry = Math.max(hurry, 0.9 * shy)
        shyness = shy
      }
    }
    for (const other of others) {
      if (other === koi) continue
      // It keeps clear of the whole of another fish, not only its head: the nearest of a few places along it.
      let dx = 0
      let dy = 0
      let least = Infinity
      for (let joint = 0; joint < JOINTS; joint += 4) {
        const jx = other.joints[joint * 2]! - x
        const jy = other.joints[joint * 2 + 1]! - y
        const distance = Math.hypot(jx, jy)
        if (distance < least) {
          least = distance
          dx = jx
          dy = jy
        }
      }
      const close = nearness(least, (koi.length + other.length) * APART)
      if (close > 0) {
        const off = turnTo(koi.heading, Math.atan2(dy, dx))
        lean -= (Math.sign(off) || 1) * 1.1 * close
        // With the other in its way it also eases off and lets it pass: steering alone is too slow for a big fish.
        wait = Math.max(wait, close * Math.max(0, Math.cos(off)))
      }
    }
  }

  // The edge of the pond. A fish that is not on its way out sees it coming and turns along it, easing off as it does.
  let edge = 0
  if (!fleeing && !koi.outbound) {
    // The water it keeps to ends a little inside the pond, so that its flank stays in sight as it goes along the edge.
    const inside = Math.min(koi.length * 0.16, pond.width * 0.2, pond.height * 0.2)
    const pondRect = { left: inside, top: inside, right: pond.width - inside, bottom: pond.height - inside }
    const ahead = koi.length * EDGE_AHEAD
    const over = (heading: number): number => distanceToRect(x + Math.cos(heading) * ahead, y + Math.sin(heading) * ahead, pondRect)
    const out = over(koi.heading)
    if (out > 0) {
      edge = Math.min(1, out / (koi.length * 0.45))
      // Whichever way round brings it back over water sooner; if neither does, the way it wanted to go anyway.
      const one = over(koi.heading + 0.5)
      const other = over(koi.heading - 0.5)
      const side = Math.abs(one - other) > 1 ? (one < other ? 1 : -1) : Math.sign(turnTo(koi.heading, want)) || 1
      lean += side * EDGE_TURN * edge
      wait = Math.max(wait, 0.5 * edge)
    }
  }

  const diff = turnTo(koi.heading, want)
  const limit = fleeing ? DART_TURN : CALM_TURN
  let wantTurn = clamp(diff * (fleeing ? 9 : 0.8), -limit, limit) + lean
  if (!fleeing) {
    // Past the edge nobody sees how it comes round, and the sooner it is back the less the water stands empty.
    const unseen = nearness(koi.length * 0.5 - distanceToRect(x, y, { left: 0, top: 0, right: pond.width, bottom: pond.height }), koi.length * 0.5)
    const tight = Math.min(TIGHTEST + (TIGHTEST_SHY - TIGHTEST) * Math.max(shyness, unseen), TIGHTEST + (TIGHTEST_EDGE - TIGHTEST) * edge)
    const most = Math.max(koi.speed, koi.cruise * 0.5) / (koi.length * tight)
    wantTurn = clamp(wantTurn, -most, most)
  }
  koi.turn += (wantTurn - koi.turn) * (1 - Math.exp(-dt / (fleeing ? 0.06 : 0.6 - 0.42 * shyness)))
  koi.heading += koi.turn * dt

  // A fish glides and gathers itself by turns; it does not hold one speed.
  const glide = 0.82 + 0.18 * Math.sin(koi.clock * 0.31 * TURN + koi.sway[3])
  const target = koi.leaving ? koi.exitSpeed : koi.cruise * ((glide + hurry) * (1 - GIVE_WAY * wait) + DART * koi.fear)
  koi.speed += (target - koi.speed) * (1 - Math.exp(-dt / (target > koi.speed ? 0.1 : 0.8 - 0.5 * edge)))
  koi.fear *= Math.exp(-dt / FRIGHT)
  if (koi.fear < 0.01) koi.fear = 0

  x += Math.cos(koi.heading) * koi.speed * dt
  y += Math.sin(koi.heading) * koi.speed * dt
  joints[0] = x
  joints[1] = y

  const pace = koi.speed / koi.length
  koi.phase = (koi.phase + dt * TURN * (BEAT + BEAT_PER_SPEED * pace)) % TURN
  // It swims harder to get up speed than to keep it.
  const push = clamp((target - koi.speed) / koi.cruise, 0, 2)
  const effort = 0.75 + 0.5 * clamp(pace / 0.9, 0, 1.6) + 0.35 * push
  koi.effort += (effort - koi.effort) * (1 - Math.exp(-dt / 0.25))

  drag(koi)
}

/** Each joint follows the one before it at a fixed distance, and may not fold too sharply against it. */
function drag(koi: Koi): void {
  const joints = koi.joints
  const segment = koi.length / (JOINTS - 1)
  let before = koi.heading + Math.PI
  for (let i = 1; i < JOINTS; i++) {
    const px = joints[i * 2 - 2]!
    const py = joints[i * 2 - 1]!
    let angle = Math.atan2(joints[i * 2 + 1]! - py, joints[i * 2]! - px)
    const most = BEND_HEAD + (BEND_TAIL - BEND_HEAD) * (i / (JOINTS - 1))
    angle = before + clamp(turnTo(before, angle), -most, most)
    joints[i * 2] = px + Math.cos(angle) * segment
    joints[i * 2 + 1] = py + Math.sin(angle) * segment
    before = angle
  }
}

/**
 * A tap on the water at the message box. The fish darts away from the box,
 * more the nearer it is, then keeps its distance for a while. A fish that is
 * already keeping away only flinches.
 */
export function startle(koi: Koi, pond: Pond): void {
  if (koi.leaving) return
  const box = pond.box ?? { left: pond.width / 2, right: pond.width / 2, top: pond.height / 2, bottom: pond.height / 2 }
  const x = koi.joints[0]!
  const y = koi.joints[1]!
  const distance = distanceToRect(x, y, box)
  const felt = TAP_LEAST + (1 - TAP_LEAST) * nearness(distance, TAP_REACH)
  const kick = koi.wary > 0 ? felt * TAP_AGAIN : felt
  if (kick > koi.fear) {
    // Away from the nearest part of the box; from under it, away from its middle.
    const nearX = clamp(x, box.left, box.right)
    const nearY = clamp(y, box.top, box.bottom)
    let dx = x - nearX
    let dy = y - nearY
    if (distance < 1) {
      dx = x - (box.left + box.right) / 2
      dy = (y - (box.top + box.bottom) / 2) * 3
    }
    let straight = dx === 0 && dy === 0 ? koi.heading : Math.atan2(dy, dx)
    // A fish by the edge does not bolt out of the pond: it goes along the edge, the way one does along a wall.
    // Of the ways it could go, it takes the one nearest straight away that ends in the water.
    // How far the dart and the glide after it carry the fish.
    const carry = koi.cruise * DART * FRIGHT * kick * 2.4
    const keep = koi.length * 0.2
    const water = { left: keep, top: keep, right: pond.width - keep, bottom: pond.height - keep }
    if (distanceToRect(x, y, water) < koi.length * 0.5) {
      let best = straight
      let least = Infinity
      for (let step = 0; step <= 12; step++) {
        const off = ((step + 1) >> 1) * 0.3 * (step % 2 ? 1 : -1)
        const ex = x + Math.cos(straight + off) * carry
        const ey = y + Math.sin(straight + off) * carry
        // Out of the water is worst, back towards the box next, and a turn from straight away costs a little.
        const cost = distanceToRect(ex, ey, water) * 2 + Math.max(0, distance - distanceToRect(ex, ey, box)) * 3 + Math.abs(off) * carry * 0.5
        if (cost < least) {
          least = cost
          best = straight + off
        }
      }
      straight = best
    }
    // Not a full about-face when it is already going roughly the right way, and never two fish alike.
    const flee = straight + (koi.random() - 0.5) * 0.7
    koi.away = koi.heading + turnTo(koi.heading, flee) * (koi.wary > 0 ? 0.5 : 1)
    koi.fear = kick
  }
  if (koi.wary <= 0) {
    koi.wary = WARY
    koi.outbound = false
    // Somewhere to go once the fright is over that is not back where it came from.
    chooseGoal(koi, pond, [])
  }
  koi.wary = WARY
}

/** The first message has been sent: off the nearest edge, quickly. */
export function leave(koi: Koi, pond: Pond): void {
  if (koi.leaving) return
  // Judged from the middle of the fish, so one that is half out already goes on out.
  const mid = Math.floor(JOINTS / 2)
  const mx = (koi.joints[0]! + koi.joints[mid * 2]!) / 2
  const my = (koi.joints[1]! + koi.joints[mid * 2 + 1]!) / 2
  const hx = koi.joints[0]!
  const hy = koi.joints[1]!
  // Each edge costs its distance, and less if the fish is already pointed that way.
  const edges: [number, number][] = [
    [mx, Math.PI],
    [pond.width - mx, 0],
    [my, -Math.PI / 2],
    [pond.height - my, Math.PI / 2],
  ]
  let best = edges[0]!
  let least = Infinity
  for (const edge of edges) {
    const facing = Math.cos(turnTo(koi.heading, edge[1]))
    const cost = Math.max(0, edge[0]) + koi.length * 0.35 * (1 - facing)
    if (cost < least) {
      least = cost
      best = edge
    }
  }
  const out = best[1]
  // Not square to the edge: it keeps a little of the way it was going.
  koi.away = out + clamp(turnTo(out, koi.heading), -0.45, 0.45)
  const toEdge =
    out === 0 ? pond.width - hx : out === Math.PI ? hx : out > 0 ? pond.height - hy : hy
  koi.exitSpeed = Math.max(koi.cruise * 3, (Math.max(0, toEdge) + koi.length * 1.25) / LEAVE_SECONDS)
  koi.leaving = true
  koi.fear = 0
  koi.outbound = true
}

/** Whether no part of the fish is over the pond any longer (its fins reach `margin` beyond its spine). */
export function isGone(koi: Koi, pond: Pond, margin = koi.length * 0.2): boolean {
  for (let i = 0; i < JOINTS; i++) {
    const x = koi.joints[i * 2]!
    const y = koi.joints[i * 2 + 1]!
    if (x > -margin && x < pond.width + margin && y > -margin && y < pond.height + margin) return false
  }
  return true
}

/**
 * Puts a fish just past the edge nearest `to`, pointed at it and on its way
 * there: how the fish come back when a chat is empty again.
 */
export function enter(koi: Koi, pond: Pond, to: Point): void {
  const edges: [number, number, number][] = [
    [to.x, -koi.length * 0.1, to.y],
    [pond.width - to.x, pond.width + koi.length * 0.1, to.y],
  ]
  const from = edges[0]![0] <= edges[1]![0] ? edges[0]! : edges[1]!
  const start = { x: from[1], y: clamp(from[2] + (koi.random() - 0.5) * pond.height * 0.3, 0, pond.height) }
  const heading = Math.atan2(to.y - start.y, to.x - start.x)
  const segment = koi.length / (JOINTS - 1)
  for (let i = 0; i < JOINTS; i++) {
    koi.joints[i * 2] = start.x - Math.cos(heading) * segment * i
    koi.joints[i * 2 + 1] = start.y - Math.sin(heading) * segment * i
  }
  koi.heading = heading
  koi.turn = 0
  koi.speed = koi.cruise * 1.6
  koi.goal = { x: to.x, y: to.y }
  koi.goalAge = 0
  koi.outbound = false
  koi.leaving = false
  koi.fear = 0
  koi.wary = 0
}

/**
 * The chat is empty again before the fish had finished leaving: one that is
 * still in sight turns back for `to`, one that has gone comes in again.
 */
export function comeBack(koi: Koi, pond: Pond, to: Point): void {
  if (isGone(koi, pond)) return enter(koi, pond, to)
  koi.leaving = false
  koi.outbound = false
  koi.goal = { x: to.x, y: to.y }
  koi.goalAge = 0
}

/** A fish as it is drawn: each joint with the swim wave in it, and the way across the body there. */
export interface Pose {
  /** x and y of each joint. */
  points: Float32Array
  /** A unit vector across the body at each joint, pointing to the fish's right. */
  across: Float32Array
}

export function makePose(): Pose {
  return { points: new Float32Array(JOINTS * 2), across: new Float32Array(JOINTS * 2) }
}

/**
 * The fish at this instant. The wave that drives it runs from head to tail
 * and grows as it goes: the head barely yaws, the tail tips swing widest.
 */
export function pose(koi: Koi, out: Pose): Pose {
  const { joints } = koi
  const { points, across } = out
  const last = JOINTS - 1
  for (let i = 0; i < JOINTS; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(last, i + 1)
    const tx = joints[b * 2]! - joints[a * 2]!
    const ty = joints[b * 2 + 1]! - joints[a * 2 + 1]!
    const size = Math.hypot(tx, ty) || 1
    // The body runs from head to tail along (tx, ty); across it, to the fish's right, is this.
    const nx = ty / size
    const ny = -tx / size
    const s = i / last
    const grow = 0.06 + 0.94 * Math.pow(s, 1.35)
    const swing = koi.length * SWING * koi.effort * grow * Math.sin(koi.phase - s * WAVES * TURN)
    points[i * 2] = joints[i * 2]! + nx * swing
    points[i * 2 + 1] = joints[i * 2 + 1]! + ny * swing
  }
  // Across the body as it is drawn, wave and all.
  for (let i = 0; i < JOINTS; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(last, i + 1)
    const tx = points[b * 2]! - points[a * 2]!
    const ty = points[b * 2 + 1]! - points[a * 2 + 1]!
    const size = Math.hypot(tx, ty) || 1
    across[i * 2] = ty / size
    across[i * 2 + 1] = -tx / size
  }
  return out
}

/** The place `s` along a posed fish and `offset` pixels to its right. */
export function place(posed: Pose, s: number, offset: number, out: Point): Point {
  const at = clamp(s, 0, 1) * (JOINTS - 1)
  const i = Math.min(JOINTS - 2, Math.floor(at))
  const t = at - i
  const { points, across } = posed
  const nx = across[i * 2]! + (across[i * 2 + 2]! - across[i * 2]!) * t
  const ny = across[i * 2 + 1]! + (across[i * 2 + 3]! - across[i * 2 + 1]!) * t
  out.x = points[i * 2]! + (points[i * 2 + 2]! - points[i * 2]!) * t + nx * offset
  out.y = points[i * 2 + 1]! + (points[i * 2 + 3]! - points[i * 2 + 1]!) * t + ny * offset
  return out
}

/**
 * How far a breast fin's leading ray is held out from the flank behind it,
 * in radians: small is laid back along the body, large is opened. `side` is 1
 * for the fish's right. They trail half open at a cruise, fold when it
 * darts, open like brakes when it eases off, the one inside a turn is held
 * out to steer by, and they scull a little all the while.
 */
export function finAngle(koi: Koi, side: 1 | -1): number {
  const pace = koi.speed / koi.cruise
  const fast = clamp((pace - 1.1) / 2.2, 0, 1)
  const slow = clamp((0.85 - pace) / 0.6, 0, 1)
  const steer = clamp(koi.turn / 0.55, -1, 1) * side
  const scull = Math.sin(koi.phase * 0.5 + (side > 0 ? 0 : 1.3))
  return clamp(0.62 - 0.4 * fast + 0.18 * slow + 0.2 * steer + 0.07 * scull, 0.18, 0.95)
}

/** The box round a posed fish, with `margin` for its fins. */
export function boundsOf(posed: Pose, margin: number): Rect {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (let i = 0; i < JOINTS; i++) {
    const x = posed.points[i * 2]!
    const y = posed.points[i * 2 + 1]!
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    if (y > bottom) bottom = y
  }
  return { left: left - margin, top: top - margin, right: right + margin, bottom: bottom + margin }
}

/** Something the fish pass behind: a box, how round its corners are, and how much of a fish still shows right at it. */
export interface Glass {
  rect: Rect
  radius: number
  /** The share of the ink left at the glass itself, 0 to 1. */
  least: number
  /** How far out from it the water is clear again. */
  reach: number
}

/**
 * How much of the ink shows at a point, 0 to 1: full in open water, thinning
 * softly towards each pane of glass, with no edge anywhere.
 */
export function clarity(x: number, y: number, panes: readonly Glass[]): number {
  let clear = 1
  for (const pane of panes) {
    const { rect, radius } = pane
    const halfW = (rect.right - rect.left) / 2
    const halfH = (rect.bottom - rect.top) / 2
    const r = Math.min(radius, halfW, halfH)
    // The distance to a box with round corners.
    const qx = Math.abs(x - (rect.left + rect.right) / 2) - (halfW - r)
    const qy = Math.abs(y - (rect.top + rect.bottom) / 2) - (halfH - r)
    const distance = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
    if (distance >= pane.reach) continue
    const t = clamp(distance / pane.reach, 0, 1)
    const here = pane.least + (1 - pane.least) * t * t * (3 - 2 * t)
    if (here < clear) clear = here
  }
  return clear
}

/**
 * The drawing the dots are read from: for every dot of the grid, how much
 * ink it takes, 0 to 1.
 */
export interface Plate {
  cols: number
  rows: number
  ink: Float32Array
}

export function makePlate(cols: number, rows: number): Plate {
  const size = Math.max(0, cols * rows)
  return { cols, rows, ink: new Float32Array(size) }
}

/**
 * A coat: how much ink each part of a fish takes, 0 to 1, which is how large
 * its dots are. A fish is modelled in tone, not outlined: its back takes one
 * tone along the spine and another at the flank, and everything else is said
 * against those.
 */
export interface Coat {
  /** The back along the spine, the back at the flank, and what the last dot of the edge takes on top. */
  spine: number
  flank: number
  rim: number
  /** The head keeps this share of the back's tone. The line of the gill covers adds this much, and the eyes are this tone. */
  head: number
  gill: number
  eye: number
  /** The fin along the back, seen from above as a line. */
  dorsal: number
  /** A mark on the spine. */
  mark: number
  /** A fin's web at its root, and the firm ray along its leading edge. The tail's web and its outer rays likewise. */
  fin: number
  ray: number
  tail: number
  tailRay: number
}

/**
 * Each coat twice, because a dot picture cannot simply be inverted. On paper
 * a dot is as large as the fish is dark: the back is darkest along the spine
 * and pales to the flank, and the marks are darker still. At night a dot is
 * as large as the fish is bright: the back catches the light along the spine
 * and the marks are left dim.
 */
export const COATS: { paper: Coat; night: Coat }[] = [
  // Pale, with broad steps of ink.
  {
    paper: { spine: 0.58, flank: 0.28, rim: 0.1, head: 0.88, gill: 0.3, eye: 0.92, dorsal: 0.74, mark: 0.97, fin: 0.42, ray: 0.2, tail: 0.48, tailRay: 0.08 },
    night: { spine: 0.86, flank: 0.4, rim: 0, head: 0.94, gill: -0.16, eye: 0.12, dorsal: 1, mark: 0.58, fin: 0.5, ray: 0.2, tail: 0.5, tailRay: 0.08 },
  },
  // One quiet tone, darker than the others by day and dimmer by night.
  {
    paper: { spine: 0.94, flank: 0.46, rim: 0.04, head: 0.9, gill: -0.3, eye: 1, dorsal: 1, mark: 0, fin: 0.5, ray: 0.2, tail: 0.52, tailRay: 0.08 },
    night: { spine: 0.62, flank: 0.24, rim: 0.1, head: 0.88, gill: 0.26, eye: 0.9, dorsal: 0.85, mark: 0, fin: 0.4, ray: 0.18, tail: 0.4, tailRay: 0.08 },
  },
  // Pale, with a few flecks of ink.
  {
    paper: { spine: 0.58, flank: 0.28, rim: 0.1, head: 0.88, gill: 0.3, eye: 0.92, dorsal: 0.74, mark: 0.97, fin: 0.42, ray: 0.2, tail: 0.48, tailRay: 0.08 },
    night: { spine: 0.86, flank: 0.4, rim: 0, head: 0.94, gill: -0.16, eye: 0.12, dorsal: 1, mark: 0.5, fin: 0.5, ray: 0.2, tail: 0.5, tailRay: 0.08 },
  },
]

/** The coat a fish wears on paper, or at night. */
export function coatOf(koi: Koi, paper: boolean): Coat {
  const pair = COATS[koi.coat % COATS.length]!
  return paper ? pair.paper : pair.night
}

/*
 * The drawing. Each of these is one choice, as a share of the fish's length
 * unless it says otherwise.
 */
/** Room round a fish's spine for its fins. */
export const FIN_ROOM = 0.3
/** Where the tail fan begins to show from under the body. */
const TAIL_ROOT = BODY_END - 0.05
/** How deep the notch between the tail's two lobes is, and how much is rounded off each tip. */
const NOTCH = 0.09
const TIP = 0.06
/** How far the hem of the tail trails behind the swing of its root. */
const TAIL_LAG = 0.022
/** How many rays show across the tail, and how strongly. */
const TAIL_RAYS = 4.5
const TAIL_RAY_DEPTH = 0.2
/** How much paler a fin is at its hem than at its root, and the tail. */
const FIN_THIN = 0.42
const TAIL_THIN = 0.48
/** The breast fins: where they are rooted along the body and out towards the flank, and how long they are. */
const BREAST_AT = 0.175
const BREAST_OUT = 0.92
const BREAST = 0.19
/** How much of the angle between its leading ray and the flank a fin's web fills. */
const FIN_OPEN = 0.68
/** The small pair under the belly, seen past the flanks. */
const BELLY_AT = 0.47
const BELLY = 0.082
/** The gill covers end here on the spine and this much further back at the flank; the line is this wide, in dots. */
const GILL = 0.15
const GILL_SWEEP = 0.045
const GILL_WIDTH = 1
/** The eyes: how far along, and how far out towards the flank. */
const EYE_AT = 0.066
const EYE_OUT = 0.7
/** The fin along the back: from here to here, and how far it leans against the swing of the body. */
const DORSAL_FROM = 0.29
const DORSAL_TO = 0.6
const DORSAL_LEAN = 0.012
/** A mark is this much paler at the flank than on the spine. */
const MARK_FLANK = 0.74
/** Where one fish lies over another, the one beneath is cleared for this many dots round it, down to this share of its ink. */
const MOAT = 2.6
const MOAT_LEAST = 0.08

const TABLE = 256
const WIDTHS = new Float32Array(TABLE + 1)
const SPREADS = new Float32Array(TABLE + 1)
for (let i = 0; i <= TABLE; i++) {
  WIDTHS[i] = halfWidth(i / TABLE)
  SPREADS[i] = tailSpread(i / TABLE)
}
/** A width read from a table: these are asked for at every dot. */
function tabled(table: Float32Array, s: number): number {
  const at = (s < 0 ? 0 : s > 1 ? 1 : s) * TABLE
  const i = at | 0
  return i >= TABLE ? table[TABLE]! : table[i]! + (table[i + 1]! - table[i]!) * (at - i)
}

/** 0 below 0, 1 above 1, and eased between. */
function ease(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

function unit(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/**
 * The ink of a fish's back at a place on it: `s` along the fish and `offset`
 * pixels to the right of its spine, where the flank is `half` pixels out.
 * This is where a koi is told from a blob: the tone falls from the spine to
 * the flank, the head is smooth and a shade apart with the gill covers
 * closing it, the eyes are two small marks, and a thin fin runs down the back.
 */
export function backTone(koi: Koi, coat: Coat, s: number, offset: number, half: number, pitch: number): number {
  const length = koi.length
  const away = Math.abs(offset)
  const u = half > 0 ? Math.min(1, away / half) : 1
  const ridge = 1 - u * u
  const lift = ridge * Math.sqrt(ridge)
  let tone = coat.flank + (coat.spine - coat.flank) * lift

  const mark = coat.mark > 0 ? markAt(koi, s / BODY_END, half > 0 ? clamp(offset / half, -1, 1) : 0) : 0
  if (mark > 0.004) {
    const depth = MARK_FLANK + (1 - MARK_FLANK) * lift
    tone += (coat.mark * depth - tone) * mark
  }

  const gill = GILL + GILL_SWEEP * u * u
  if (s < gill + 0.04) {
    // The head, up to the gill covers; then their line, firmer out at the flank where the cover stands off the body.
    tone *= 1 + (coat.head - 1) * (1 - ease((s - gill) / 0.02 + 0.5))
    const across = ((s - gill) * length) / (GILL_WIDTH * pitch)
    if (across > -2.5 && across < 2.5) tone += coat.gill * Math.exp(-across * across) * (0.3 + 0.7 * u)
    const es = (s - EYE_AT) * length
    const eu = (u - EYE_OUT) * half
    const size = Math.max(0.62 * pitch, 0.011 * length)
    const from = (es * es + eu * eu) / (size * size)
    if (from < 3.9) {
      const eye = Math.min(1, Math.exp(-from) * 1.25)
      tone += (coat.eye - tone) * eye
    }
  }

  // The fin is a line: only the dots along the spine can be on it.
  if (s > DORSAL_FROM - 0.04 && s < DORSAL_TO + 0.04 && away < 2.2 * pitch + DORSAL_LEAN * length) {
    const shown = ease((s - DORSAL_FROM + 0.04) / 0.08) * (1 - ease((s - DORSAL_TO + 0.1) / 0.14))
    // It stands up from the back, so it leans away from the way the body is swinging.
    const lean = DORSAL_LEAN * length * koi.effort * Math.sin(koi.phase - s * WAVES * TURN - 1.2)
    const across = (offset - lean) / (0.62 * pitch)
    tone += (coat.dorsal - tone) * 0.8 * shown * Math.exp(-across * across)
  }

  const edge = (half - away) / pitch
  if (edge < 1 && coat.rim !== 0) tone += coat.rim * (1 - Math.max(0, edge)) * (1 - Math.max(0, edge))
  return unit(tone)
}

/** Where the plate's dots are on the page: its first dot starts at (`left`, `top`) and they are `pitch` apart. */
export interface Screen {
  left: number
  top: number
  pitch: number
}

/** A box of dots on the plate: from `left` up to `right`, from `top` up to `bottom`. */
export interface Cells {
  left: number
  top: number
  right: number
  bottom: number
}

const FAR = Infinity
let near = new Float32Array(0)
let along = new Float32Array(0)
let aside = new Float32Array(0)
let covered = new Float32Array(0)

const spot: Point = { x: 0, y: 0 }
const spot2: Point = { x: 0, y: 0 }

/**
 * Paints a posed fish onto the plate, over whatever is there, and says which
 * box of dots it touched (nothing, if it is off the plate). One dot is one
 * sample of the picture.
 *
 * Nothing here is an outline that gets filled. Every dot near the fish finds
 * the nearest place on its spine, which tells it how far along the fish it
 * is and how far out, and the tone is worked out from those two numbers; a
 * dot the fish only partly covers takes that share of it. So the picture is
 * smooth however the fish bends, and changes smoothly as it moves across the
 * dots: nothing shimmers.
 *
 * `strength` scales all its ink (a fish mostly under glass is printed
 * fainter). With `over`, whatever lies beneath is cleared for a little way
 * round the fish, so that one fish crossing another reads as two.
 */
export function paint(plate: Plate, koi: Koi, posed: Pose, screen: Screen, coat: Coat, strength = 1, over = false): Cells | null {
  const { left, top, pitch } = screen
  const { cols, rows, ink } = plate
  const length = koi.length
  const bounds = boundsOf(posed, length * FIN_ROOM)
  const c0 = Math.max(0, Math.floor((bounds.left - left) / pitch))
  const r0 = Math.max(0, Math.floor((bounds.top - top) / pitch))
  const c1 = Math.min(cols, Math.ceil((bounds.right - left) / pitch))
  const r1 = Math.min(rows, Math.ceil((bounds.bottom - top) / pitch))
  if (c1 <= c0 || r1 <= r0) return null
  const width = c1 - c0
  const size = width * (r1 - r0)
  if (near.length < size) {
    near = new Float32Array(size * 2)
    along = new Float32Array(size * 2)
    aside = new Float32Array(size * 2)
    covered = new Float32Array(size * 2)
  }
  near.fill(FAR, 0, size)
  covered.fill(0, 0, size)

  const { points } = posed
  const last = JOINTS - 1
  const gap = over ? pitch * MOAT : 0
  const soft = pitch * 1.5
  // The dots the spine can reach, which is far fewer than the box with room for the fins.
  let u0 = c1
  let u1 = c0
  let v0 = r1
  let v1 = r0

  // The nearest place on the spine to every dot within reach of it, one stretch of spine at a time.
  for (let i = 0; i < last; i++) {
    const ax = points[i * 2]!
    const ay = points[i * 2 + 1]!
    const dx = points[i * 2 + 2]! - ax
    const dy = points[i * 2 + 3]! - ay
    const span2 = dx * dx + dy * dy || 1
    const per = 1 / span2
    const sFar = (i + 1) / last
    const reach = Math.max(tabled(WIDTHS, i / last), tabled(WIDTHS, sFar), sFar > TAIL_ROOT ? tabled(SPREADS, sFar) : 0) * length + soft + gap
    // The tail runs a dot past the last joint, so its hem is as soft as its sides.
    const most = i === last - 1 ? 1 + soft / Math.sqrt(span2) : 1
    const room = reach + (i === last - 1 ? soft : 0)
    const from = Math.max(c0, Math.floor((Math.min(ax, ax + dx) - room - left) / pitch))
    const to = Math.min(c1, Math.ceil((Math.max(ax, ax + dx) + room - left) / pitch))
    const first = Math.max(r0, Math.floor((Math.min(ay, ay + dy) - room - top) / pitch))
    const end = Math.min(r1, Math.ceil((Math.max(ay, ay + dy) + room - top) / pitch))
    const reach2 = reach * reach
    if (from < u0) u0 = from
    if (to > u1) u1 = to
    if (first < v0) v0 = first
    if (end > v1) v1 = end
    for (let row = first; row < end; row++) {
      const py = top + (row + 0.5) * pitch - ay
      const line = (row - r0) * width - c0
      for (let col = from; col < to; col++) {
        const px = left + (col + 0.5) * pitch - ax
        let t = (px * dx + py * dy) * per
        t = t < 0 ? 0 : t > most ? most : t
        const qx = px - dx * t
        const qy = py - dy * t
        const d2 = qx * qx + qy * qy
        const at = line + col
        if (d2 > reach2 || d2 >= near[at]!) continue
        near[at] = d2
        along[at] = (i + t) / last
        // To the fish's right is positive.
        aside[at] = px * dy - py * dx >= 0 ? Math.sqrt(d2) : -Math.sqrt(d2)
      }
    }
  }

  const tailFull = tabled(SPREADS, 1) * length
  // The hem of the tail trails behind the swing of its root, which is what makes it cloth and not a paddle.
  const lag = -TAIL_LAG * length * koi.effort * Math.cos(koi.phase - 0.9 * WAVES * TURN)
  for (let row = v0; row < v1; row++) {
    const line = (row - r0) * width - c0
    for (let col = u0; col < u1; col++) {
      const at = line + col
      if (near[at]! === FAR) continue
      const s = along[at]!
      const offset = aside[at]!
      const away = Math.abs(offset)
      const half = tabled(WIDTHS, s) * length
      const index = row * cols + col
      let inked = ink[index]!

      let body = 0
      if (s < BODY_END + 0.04) {
        body = unit((half - away) / pitch + 0.5)
        // The body ends in the root of the tail, not in a stalk down the middle of the fan.
        if (s > BODY_END - 0.03) body *= 1 - ease((s - BODY_END + 0.03) / 0.07)
      }
      let outside = away - half

      let tail = 0
      let tailTone = 0
      if (s > TAIL_ROOT) {
        const out = (s - TAIL_ROOT) / (1 - TAIL_ROOT)
        const swung = offset - lag * out * out
        const from = Math.abs(swung)
        const spread = tabled(SPREADS, s) * length
        const q = Math.min(1, from / tailFull)
        // The hem: notched in the middle, each lobe rounded at its tip.
        const hem = 1 - NOTCH * (1 - q) * Math.sqrt(1 - q) - TIP * ease((q - 0.7) / 0.3)
        const rear = (hem - s) * length
        tail = unit((spread - from) / pitch + 0.5) * unit(rear / pitch + 0.5) * ease(out / 0.14)
        if (tail > 0) {
          const far = unit((s - TAIL_ROOT) / (hem - TAIL_ROOT))
          const v = from / spread
          // Pale and paler towards the hem, with the outer rays firmer and the others showing as streaks from the root.
          const web = coat.tail * (1 - TAIL_THIN * far * Math.sqrt(Math.sqrt(far)))
          const outer = coat.tailRay * ease((v - 0.5) / 0.5) * (1 - 0.6 * far)
          tailTone = (web + outer) * (1 + TAIL_RAY_DEPTH * far * Math.cos(v * Math.PI * 2 * TAIL_RAYS))
        }
        const beyond = Math.max(from - spread, -rear)
        if (beyond < outside || s > BODY_END) outside = beyond
      }

      if (gap > 0 && outside > 0 && outside < gap && inked > 0) {
        const t = outside / gap
        const keep = MOAT_LEAST + (1 - MOAT_LEAST) * t * t
        inked *= keep
      }
      if (tail > 0) {
        inked += (tailTone * strength - inked) * tail
      }
      if (body > 0) {
        const tone = backTone(koi, coat, s, offset, half, pitch)
        inked += (tone * strength - inked) * body
        covered[at] = body
      }
      if (inked !== ink[index]) ink[index] = inked
    }
  }

  // The fins come out from under the body: each is laid only where the body is not.
  const box: Cells = { left: c0, top: r0, right: c1, bottom: r1 }
  const touched: Cells = u1 > u0 && v1 > v0 ? { left: u0, top: v0, right: u1, bottom: v1 } : { left: c0, top: r0, right: c0, bottom: r0 }
  const fast = clamp((koi.speed / koi.cruise - 1.1) / 2.2, 0, 1)
  for (const side of [1, -1] as const) {
    const angle = finAngle(koi, side)
    // The web opens back from the ray but never as far as the flank, so water shows between fin and body.
    const spread = FIN_OPEN * angle
    // Its tip is bent back by the water, more the faster the fish goes.
    const curl = 0.16 + 0.3 * fast + 0.1 * Math.sin(koi.phase * 0.5 + (side > 0 ? 0.6 : 1.9))
    fan(plate, koi, posed, screen, box, touched, BREAST_AT, BREAST_OUT, side, BREAST * length, angle, spread, curl, coat.fin, coat.ray, strength)
    const belly = 0.42 + 0.1 * Math.sin(koi.phase * 0.5 + (side > 0 ? 2.2 : 3.4)) - 0.16 * fast
    fan(plate, koi, posed, screen, box, touched, BELLY_AT, 0.7, side, BELLY * length, belly, belly - 0.06, 0.1, coat.fin * 0.85, coat.ray * 0.6, strength)
  }
  return touched.right > touched.left && touched.bottom > touched.top ? touched : null
}

/**
 * One fin: a fan rooted on the flank `s` along the fish and `out` of the way
 * to its edge, on `side`. Its leading ray is `reach` long and held `angle`
 * out from the body behind it; the web opens `spread` back from that ray
 * towards the flank, so the fin is narrow at its root and widest at its hem.
 * The ray is the firm part. The web thins to almost nothing at the hem, and
 * the whole fan bends back towards its tip by `curl`.
 */
function fan(
  plate: Plate,
  koi: Koi,
  posed: Pose,
  screen: Screen,
  box: Cells,
  touched: Cells,
  s: number,
  out: number,
  side: 1 | -1,
  reach: number,
  angle: number,
  spread: number,
  curl: number,
  web: number,
  ray: number,
  strength: number
): void {
  const { left, top, pitch } = screen
  const half = halfWidth(s) * koi.length * out
  const root = place(posed, s, side * half, spot)
  const behind = place(posed, s + 0.06, side * half, spot2)
  // Along the flank towards the tail, and straight out from it.
  let tx = behind.x - root.x
  let ty = behind.y - root.y
  const span = Math.hypot(tx, ty) || 1
  tx /= span
  ty /= span
  const ox = ty * side
  const oy = -tx * side
  // Along the leading ray, and across the fan from it towards the flank.
  const ax = tx * Math.cos(angle) + ox * Math.sin(angle)
  const ay = ty * Math.cos(angle) + oy * Math.sin(angle)
  const bx = tx * Math.sin(angle) - ox * Math.cos(angle)
  const by = ty * Math.sin(angle) - oy * Math.cos(angle)

  const room = reach + pitch
  // The fan lies between its root, the tip of its ray and the tip of its inner edge, with a little over for the bend.
  const inner = angle - spread - curl
  const ix = tx * Math.cos(inner) + ox * Math.sin(inner)
  const iy = ty * Math.cos(inner) + oy * Math.sin(inner)
  const pad = pitch * 1.5 + reach * 0.12
  const from = Math.max(box.left, Math.floor((root.x + Math.min(0, ax * reach, ix * reach) - pad - left) / pitch))
  const to = Math.min(box.right, Math.ceil((root.x + Math.max(0, ax * reach, ix * reach) + pad - left) / pitch))
  const first = Math.max(box.top, Math.floor((root.y + Math.min(0, ay * reach, iy * reach) - pad - top) / pitch))
  const end = Math.min(box.bottom, Math.ceil((root.y + Math.max(0, ay * reach, iy * reach) + pad - top) / pitch))
  if (to <= from || end <= first) return
  if (from < touched.left) touched.left = from
  if (to > touched.right) touched.right = to
  if (first < touched.top) touched.top = first
  if (end > touched.bottom) touched.bottom = end
  const width = box.right - box.left
  for (let row = first; row < end; row++) {
    const vy = top + (row + 0.5) * pitch - root.y
    const line = (row - box.top) * width - box.left
    for (let col = from; col < to; col++) {
      const under = covered[line + col]!
      if (under >= 1) continue
      const vx = left + (col + 0.5) * pitch - root.x
      const r = Math.hypot(vx, vy)
      if (r > room) continue
      const bent = r / reach
      const turn = Math.atan2(vx * bx + vy * by, vx * ax + vy * ay) - curl * bent * bent
      if (turn < -0.7 || turn > spread + 0.7) continue
      const q = unit(turn / spread)
      // The hem is a round lobe: longest in the middle of the web, drawn in at the ray and at the inner edge.
      const hem = reach * (0.78 + 0.22 * Math.sin(Math.PI * (0.12 + 0.76 * q)))
      const cover = unit((turn * r) / pitch + 0.5) * unit(((spread - turn) * r) / pitch + 0.5) * unit((hem - r) / pitch + 0.5) * (1 - under)
      if (cover < 0.004) continue
      const far = Math.min(1, r / hem)
      const line2 = (turn * r) / (0.8 * pitch)
      const tone = web * (1 - FIN_THIN * Math.pow(far, 1.3)) + ray * Math.exp(-line2 * line2) * (1 - 0.7 * far)
      const index = row * plate.cols + col
      plate.ink[index] = plate.ink[index]! + (tone * strength - plate.ink[index]!) * cover
    }
  }
}

/**
 * How much of a fish is under glass, 0 to 1: the share of places along its
 * body where `clearAt` (how much ink shows there, as `clarity` gives) says
 * most of it is hidden.
 */
export function sunk(posed: Pose, clearAt: (x: number, y: number) => number): number {
  const count = Math.round((JOINTS - 1) * BODY_END) + 1
  let under = 0
  for (let i = 0; i < count; i++) under += 1 - ease((clearAt(posed.points[i * 2]!, posed.points[i * 2 + 1]!) - 0.4) / 0.4)
  return under / count
}

/** A fish this much under glass keeps this much of its ink: mostly hidden, what still shows beside the glass fades with it. */
const SUNK_FROM = 0.35
const SUNK_LEAST = 0.5
export function showing(under: number): number {
  return 1 - (1 - SUNK_LEAST) * ease((under - SUNK_FROM) / (0.95 - SUNK_FROM))
}
