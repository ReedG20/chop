import { arc, type Point, type Sketch, type Stroke } from "./paths"

/**
 * Chop's doodles: small drawings of the things an editor handles, each a few
 * strokes on a 100 by 100 sheet (the garden's are taller). They are drawn
 * bold and plain because most are shown about 20 pixels across, where a
 * charcoal line is a twelfth of the sheet wide.
 */

const sheet = (strokes: Stroke[], width = 100, height = 100): Sketch => ({ width, height, strokes })
const line = (points: Point[], curve = 0.15, weight?: number): Stroke => ({ points, curve, ...(weight ? { weight } : {}) })
const curve = (points: Point[], amount = 0.7, weight?: number): Stroke => ({ points, curve: amount, ...(weight ? { weight } : {}) })
/** A closed loop, drawn a little past where it began as a hand does. */
const loop = (cx: number, cy: number, rx: number, ry = rx, from = -100): Stroke => ({
  points: arc(cx, cy, rx, ry, from, from + 385, 10),
  curve: 0.8,
})
/** A dot: the pen set down and turned. */
const dot = (cx: number, cy: number, r = 3.5): Stroke => ({ points: arc(cx, cy, r, r, 0, 420, 6), curve: 0.8, weight: 1.25 })

export const DOODLES = {
  /** Looking at footage or a still. */
  eye: sheet([
    curve([[7, 53], [27, 31], [50, 24], [73, 31], [93, 53]]),
    curve([[93, 53], [73, 73], [50, 79], [27, 73], [7, 53]]),
    loop(50, 52, 11),
  ]),
  /** Listening: sound as a row of levels. */
  sound: sheet([
    line([[12, 41], [12, 61]]),
    line([[31, 25], [31, 77]]),
    line([[50, 11], [50, 89]]),
    line([[69, 29], [69, 71]]),
    line([[88, 40], [88, 60]]),
  ]),
  /** Reading the guide. */
  book: sheet([
    curve([[50, 30], [33, 21], [10, 24], [10, 75], [33, 72], [50, 81]], 0.35),
    curve([[50, 30], [67, 21], [90, 24], [90, 75], [67, 72], [50, 81]], 0.35),
    line([[50, 30], [50, 81]]),
  ]),
  /** Cutting. */
  scissors: sheet([
    loop(23, 29, 13, 13, 20),
    loop(23, 71, 13, 13, -20),
    line([[34, 37], [53, 50], [93, 75]], 0.2),
    line([[34, 63], [53, 50], [93, 25]], 0.2),
  ]),
  /** Writing words: titles and text. */
  pencil: sheet([
    line([[11, 89], [19, 65], [69, 15], [85, 31], [35, 81], [11, 89]], 0.12),
    line([[19, 65], [35, 81]]),
    line([[58, 26], [74, 42]]),
  ]),
  /** Captions: a frame with words along the bottom. */
  captions: sheet([
    curve([[16, 17], [84, 17], [92, 25], [92, 75], [84, 83], [16, 83], [8, 75], [8, 25], [16, 17]], 0.35),
    line([[24, 64], [45, 64]], 0.1, 1.15),
    line([[55, 64], [76, 64]], 0.1, 1.15),
  ]),
  /** A clip of video. */
  clip: sheet([
    curve([[15, 20], [85, 20], [91, 27], [91, 73], [85, 80], [15, 80], [9, 73], [9, 27], [15, 20]], 0.3),
    line([[42, 37], [63, 50], [42, 63], [42, 37]], 0.15),
  ]),
  /** Stills: one frame in front of another. */
  frames: sheet([
    line([[9, 30], [69, 30], [69, 86], [9, 86], [9, 30]], 0.18),
    line([[31, 30], [31, 13], [91, 13], [91, 69], [69, 69]], 0.18),
  ]),
  /** Checking the work. */
  check: sheet([line([[13, 53, 1.15], [38, 80, 1.3], [89, 19, 0.85]], 0.12)]),
  /** The playhead: showing a moment. */
  playhead: sheet([
    line([[24, 10], [76, 10], [76, 27], [50, 45], [24, 27], [24, 10]], 0.14),
    line([[50, 45], [50, 93]]),
  ]),
  /** Something made: a new file, a generated picture. */
  spark: sheet([
    curve([[50, 6], [58, 42], [94, 50], [58, 58], [50, 94], [42, 58], [6, 50], [42, 42], [50, 6]], 0.22),
  ]),
  /** The web. */
  globe: sheet([
    loop(50, 50, 40),
    curve(arc(50, 50, 16, 40, -90, 270, 10), 0.8),
    line([[11, 50], [89, 50]]),
  ]),
  /** A question for the person. */
  question: sheet([
    curve([[29, 35], [35, 18], [52, 11], [69, 20], [70, 37], [53, 51], [50, 66]], 0.7),
    dot(50, 85, 3),
  ]),
  /** A plan: a short list. */
  list: sheet([
    dot(15, 25, 3),
    line([[33, 25], [89, 25]]),
    dot(15, 50, 3),
    line([[33, 50], [89, 50]]),
    dot(15, 75, 3),
    line([[33, 75], [73, 75]]),
  ]),
  /** Working something out. */
  spiral: sheet([
    curve(
      Array.from({ length: 22 }, (_, i): Point => {
        const t = i / 21
        const angle = t * Math.PI * 2 * 2.6 + 0.6
        const radius = 4 + t * 39
        return [50 + Math.cos(angle) * radius, 51 + Math.sin(angle) * radius * 0.94]
      }),
      0.85
    ),
  ]),
  /** The timeline: clips on lanes, and the playhead through them. */
  timeline: sheet([
    line([[9, 27], [55, 27]], 0.1, 1.3),
    line([[38, 51], [91, 51]], 0.1, 1.3),
    line([[17, 75], [71, 75]], 0.1, 1.3),
    line([[64, 8], [64, 93]], 0.1, 0.8),
  ]),
  /** Picking clips out. */
  pointer: sheet([line([[24, 10], [24, 79], [42, 63], [55, 91], [68, 85], [55, 58], [79, 56], [24, 10]], 0.1)]),
  /** It didn't work. */
  cross: sheet([line([[21, 21], [79, 79]]), line([[79, 21], [21, 79]])]),
  plus: sheet([line([[50, 13], [50, 87]]), line([[13, 50], [87, 50]])]),
  /** A folder. */
  folder: sheet([
    curve([[9, 28], [9, 79], [15, 84], [85, 84], [91, 79], [91, 35], [85, 30], [50, 30], [41, 18], [15, 18], [9, 28]], 0.3),
  ]),
  /** A clapperboard. */
  clapper: sheet([
    line([[11, 43], [89, 43], [89, 87], [11, 87], [11, 43]], 0.15),
    line([[11, 43], [9, 25], [85, 11], [89, 29], [11, 43]], 0.12),
    line([[31, 21], [41, 37]]),
    line([[55, 17], [65, 33]]),
  ]),
  star: sheet([
    line(
      [[50, 9], [61, 37], [91, 40], [68, 59], [76, 89], [50, 72], [24, 89], [32, 59], [9, 40], [39, 37], [50, 9]],
      0.2
    ),
  ]),
  heart: sheet([
    curve([[50, 88], [16, 54], [12, 30], [30, 16], [50, 34], [70, 16], [88, 30], [84, 54], [50, 88]], 0.6),
  ]),
  /** A pause: nothing said. */
  pause: sheet([line([[34, 16], [34, 84]], 0.1, 1.6), line([[66, 16], [66, 84]], 0.1, 1.6)]),
  /** A command typed in: the mark a terminal waits on. */
  prompt: sheet([line([[16, 26], [46, 50], [16, 74]], 0.12), line([[56, 78], [88, 78]])]),
  /** A file with something written on it. */
  page: sheet([
    line([[21, 9], [61, 9], [81, 29], [81, 91], [21, 91], [21, 9]], 0.14),
    line([[36, 49], [66, 49]], 0.1, 0.9),
    line([[36, 69], [58, 69]], 0.1, 0.9),
  ]),
} satisfies Record<string, Sketch>

export type DoodleName = keyof typeof DOODLES

/* ------------------------------------------------------------------ */
/* The garden: what grows along the bottom of the launcher             */
/* ------------------------------------------------------------------ */

const tall = (strokes: Stroke[], width: number, height: number): Sketch => sheet(strokes, width, height)

/** Petals round a middle, each a loop out and back. */
function petals(cx: number, cy: number, count: number, reach: number, width: number, turn = 0): Stroke[] {
  const strokes: Stroke[] = []
  for (let i = 0; i < count; i++) {
    const angle = turn + (i / count) * Math.PI * 2
    const side = angle + Math.PI / 2
    const tipX = cx + Math.cos(angle) * reach
    const tipY = cy + Math.sin(angle) * reach
    const midX = cx + Math.cos(angle) * reach * 0.55
    const midY = cy + Math.sin(angle) * reach * 0.55
    strokes.push(
      curve(
        [
          [cx + Math.cos(angle) * reach * 0.18, cy + Math.sin(angle) * reach * 0.18],
          [midX + Math.cos(side) * width, midY + Math.sin(side) * width],
          [tipX, tipY],
          [midX - Math.cos(side) * width, midY - Math.sin(side) * width],
          [cx + Math.cos(angle) * reach * 0.18, cy + Math.sin(angle) * reach * 0.18],
        ],
        0.85
      )
    )
  }
  return strokes
}

/** A leaf off a stem: out along one edge and back along the other. */
function leaf(x: number, y: number, dx: number, dy: number, belly = 0.28): Stroke {
  const nx = -dy * belly
  const ny = dx * belly
  return curve(
    [
      [x, y],
      [x + dx * 0.45 + nx, y + dy * 0.45 + ny],
      [x + dx, y + dy],
      [x + dx * 0.5 - nx * 0.5, y + dy * 0.5 - ny * 0.5],
      [x, y],
    ],
    0.8
  )
}

export const GARDEN = {
  daisy: tall(
    [
      curve([[52, 200], [48, 150, 1.1], [54, 104], [50, 62, 0.8]], 0.8),
      leaf(50, 150, -30, -22),
      leaf(52, 124, 28, -24),
      ...petals(50, 40, 7, 30, 8.5, 0.3),
      loop(50, 40, 6),
    ],
    100,
    200
  ),
  tulip: tall(
    [
      curve([[46, 180], [50, 130, 1.1], [47, 82, 0.8]], 0.8),
      curve([[48, 150], [22, 128], [14, 92], [30, 118], [48, 150]], 0.8),
      curve([[27, 30], [26, 62], [47, 82], [68, 62], [67, 30], [56, 48], [47, 22], [38, 48], [27, 30]], 0.55),
    ],
    94,
    180
  ),
  /** A sprig: a stem with leaves up both sides. */
  sprig: tall(
    [
      curve([[38, 150], [42, 100, 1.1], [36, 54], [44, 14, 0.7]], 0.8),
      leaf(41, 118, 26, -16),
      leaf(40, 96, -26, -14),
      leaf(38, 72, 24, -18),
      leaf(38, 50, -22, -16),
      leaf(41, 30, 18, -16),
    ],
    80,
    150
  ),
  /** A tuft of grass. */
  tuft: tall(
    [
      curve([[34, 70], [26, 44], [8, 26, 0.6]], 0.8),
      curve([[40, 70], [40, 36], [34, 6, 0.6]], 0.8),
      curve([[46, 70], [54, 42], [70, 22, 0.6]], 0.8),
      curve([[52, 70], [64, 56], [86, 50, 0.6]], 0.8),
    ],
    94,
    70
  ),
  /** A seedling: two leaves on a short stem. */
  sprout: tall(
    [
      curve([[40, 90], [42, 62, 1.1], [40, 40, 0.8]], 0.8),
      leaf(40, 42, -30, -26, 0.4),
      leaf(40, 42, 32, -22, 0.4),
    ],
    80,
    90
  ),
  /** A round bloom on a long stalk, like a poppy head or an allium. */
  pom: tall(
    [
      curve([[30, 170], [36, 110, 1.1], [32, 62, 0.8]], 0.8),
      leaf(34, 128, 30, -18),
      loop(32, 36, 24, 22),
      curve(arc(32, 36, 12, 11, 40, 400, 8), 0.8),
      curve([[32, 30], [33, 37], [31, 43]], 0.8),
    ],
    70,
    170
  ),
  /** A butterfly, for the air above. */
  butterfly: tall(
    [
      curve([[50, 34], [30, 6], [8, 14], [18, 36], [50, 40]], 0.7),
      curve([[50, 34], [70, 6], [92, 14], [82, 36], [50, 40]], 0.7),
      curve([[50, 40], [28, 44], [24, 62], [42, 60], [50, 42]], 0.7),
      curve([[50, 40], [72, 44], [76, 62], [58, 60], [50, 42]], 0.7),
      line([[50, 24], [50, 56]], 0.1, 1.2),
    ],
    100,
    70
  ),
  /** A rose the quick way: a spiral for a head. */
  rose: tall(
    [
      curve([[44, 190], [50, 140, 1.15], [42, 96], [48, 66, 0.8]], 0.8),
      leaf(47, 150, 30, -14),
      leaf(45, 122, -28, -20),
      curve(
        Array.from({ length: 20 }, (_, i): Point => {
          const t = i / 19
          const angle = t * Math.PI * 2 * 2.7 + 1
          const radius = 3 + t * 30
          return [48 + Math.cos(angle) * radius, 38 + Math.sin(angle) * radius * 0.95]
        }),
        0.85
      ),
    ],
    96,
    190
  ),
  /** Bells hanging off a stem that bows over. */
  bells: tall(
    [
      curve([[24, 180], [26, 110, 1.15], [34, 56], [58, 26], [84, 30, 0.7]], 0.85),
      curve([[44, 44], [36, 60], [38, 74], [54, 72], [52, 58], [44, 44]], 0.7),
      curve([[62, 28], [56, 44], [60, 58], [74, 54], [72, 40], [62, 28]], 0.7),
      curve([[84, 30], [80, 44], [84, 56], [96, 52], [94, 40], [84, 30]], 0.7),
      leaf(25, 140, 30, -26),
    ],
    104,
    180
  ),
  /** A cattail: a fat head on a straight reed, and a blade beside it. */
  cattail: tall(
    [
      curve([[30, 210], [32, 120, 1.1], [30, 20, 0.7]], 0.6),
      curve([[30, 40], [22, 48], [22, 96], [30, 104], [38, 96], [38, 48], [30, 40]], 0.75, 1.5),
      curve([[30, 210], [44, 150], [62, 96], [70, 60, 0.6]], 0.8),
    ],
    76,
    210
  ),
  /** A fern: a bowed spine with fronds getting shorter to the tip. */
  fern: tall(
    [
      curve([[20, 170], [30, 110, 1.1], [52, 56], [86, 22, 0.7]], 0.85),
      ...Array.from({ length: 7 }, (_, i): Stroke[] => {
        const t = 0.14 + i * 0.12
        // A point along the spine, near enough.
        const x = 20 + t * 62 + Math.sin(t * Math.PI) * -8
        const y = 170 - t * 148 + Math.sin(t * Math.PI) * 14
        const reach = 30 * (1 - t * 0.75)
        return [
          curve([[x, y], [x - reach * 0.7, y - reach * 0.35], [x - reach, y - reach * 0.1, 0.6]], 0.7),
          curve([[x, y], [x + reach * 0.6, y + reach * 0.5], [x + reach, y + reach * 0.55, 0.6]], 0.7),
        ]
      }).flat(),
    ],
    96,
    170
  ),
  /** A mushroom. */
  mushroom: tall(
    [
      curve([[8, 48], [20, 16], [50, 6], [80, 16], [92, 48], [50, 52], [8, 48]], 0.75),
      curve([[40, 52], [36, 78], [38, 96]], 0.7),
      curve([[60, 52], [64, 78], [62, 96]], 0.7),
      dot(34, 30, 4),
      dot(60, 26, 5),
    ],
    100,
    100
  ),
  /** Long grass, bent by something. */
  blades: tall(
    [
      curve([[20, 160], [22, 90], [6, 30, 0.5]], 0.85),
      curve([[30, 160], [36, 80], [30, 8, 0.5]], 0.85),
      curve([[40, 160], [52, 96], [74, 44, 0.5]], 0.85),
      curve([[50, 160], [62, 120], [92, 92, 0.5]], 0.85),
      curve([[26, 160], [12, 120], [2, 104, 0.5]], 0.85),
    ],
    96,
    160
  ),
  /** A flower scribbled in rather than drawn: round and round on a stalk. */
  scrawl: tall(
    [
      curve([[46, 180], [42, 130, 1.1], [50, 84, 0.8]], 0.8),
      curve(
        Array.from({ length: 30 }, (_, i): Point => {
          const t = i / 29
          const angle = t * Math.PI * 2 * 4.2
          const radius = 22 + 10 * Math.sin(t * Math.PI * 7)
          return [50 + Math.cos(angle) * radius, 44 + Math.sin(angle * 1.03 + 0.4) * radius * 0.9]
        }),
        0.85
      ),
      leaf(44, 140, -30, -12),
    ],
    100,
    180
  ),
  /** A sunflower: a dark middle and rays all round it. */
  rays: tall(
    [
      curve([[52, 200], [56, 150, 1.15], [48, 100], [50, 78, 0.8]], 0.8),
      leaf(54, 160, 34, -16),
      leaf(50, 128, -32, -22),
      ...Array.from({ length: 11 }, (_, i): Stroke => {
        const angle = (i / 11) * Math.PI * 2 + 0.2
        return line(
          [
            [50 + Math.cos(angle) * 15, 44 + Math.sin(angle) * 15, 1.2],
            [50 + Math.cos(angle) * (34 + (i % 3) * 4), 44 + Math.sin(angle) * (34 + (i % 3) * 4), 0.6],
          ],
          0.1
        )
      }),
      loop(50, 44, 12),
      curve(arc(50, 44, 6, 6, 0, 700, 12), 0.8),
    ],
    100,
    200
  ),
  /** A bee, with the loop it has just flown. */
  bee: tall(
    [
      curve([[30, 40], [36, 26], [56, 24], [66, 38], [56, 52], [36, 52], [30, 40]], 0.8),
      line([[42, 27], [42, 52]], 0.1),
      line([[52, 26], [52, 52]], 0.1),
      curve([[44, 26], [36, 6], [52, 4], [50, 24]], 0.8),
      curve([[66, 38], [84, 30], [94, 44], [82, 56], [74, 46], [86, 38], [98, 36, 0.4]], 0.85, 0.6),
    ],
    100,
    60
  ),
} satisfies Record<string, Sketch>

export type GardenName = keyof typeof GARDEN
