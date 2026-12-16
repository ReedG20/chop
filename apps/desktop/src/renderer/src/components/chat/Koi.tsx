import { useEffect, useRef } from "react"

import { onThemeChange, useAnchor } from "@/lib/art"
import { dotGrid, drawDots, snapPitch } from "@/lib/dots"
import {
  type Berth,
  type Cells,
  type Glass,
  type Koi as Fish,
  type Plate,
  type Pond,
  type Rect,
  clarity,
  coatOf,
  comeBack,
  enter,
  isGone,
  leave,
  makeKoi,
  makePlate,
  makePose,
  paint,
  pose,
  school,
  seedOf,
  showing,
  startle,
  stepKoi,
  sunk,
  FIN_ROOM,
  NARROW,
} from "@/lib/koi"
import { reducedMotion } from "@/lib/motion"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"


/*
 * Where the koi sit and how large they are is in `styles/art/koi.css`
 * (`--koi-pitch`, `--koi-pitch-narrow`, `--koi-scale`, `--koi-home-*`, `--koi-roam-*`, `--koi-ink`):
 * a different placement is one line there. What follows is how they are drawn.
 */

/*
 * The glass the fish pass behind, so that words always read: how much of the
 * ink is left right at each thing, and how far out the water is clear again.
 */
const WORDS = { least: 0.12, reach: 54, radius: 16, pad: 8 }
const MARK = { least: 0.25, reach: 26, radius: 12, pad: 2 }
const BOX = { least: 0.26, reach: 46, radius: 22, pad: 0 }
const CARDS = { least: 0.24, reach: 46, radius: 16, pad: 0 }

/** The picture is redrawn this often at most. The fish are slow; the dots hide the rest. */
const FRAME_MS = 1000 / 30
/** A window left in the background keeps its fish moving this long, then they hold still. */
const BACKGROUND_MS = 12_000

/** With reduced motion there is one still picture. The fish swim unseen for at least this long before it is taken, at most this long, in steps this long, and are wanted this far inside the edges. */
const STILL_LEAST = 1.4
const STILL_MOST = 14
const STILL_EDGE = 10
const STILL_STEP = 1 / 30

/** While the panel is changing size the fish are out of sight. This long after it last moved they are back, in milliseconds. */
const SETTLE_MS = 110
/** A pond this much wider or narrower than it was is another pond: the fish start again in it, as a share of its width. */
const ANOTHER_POND = 0.08

/** Backing stores stop at twice the CSS size. */
function pixelRatio(): number {
  return Math.min(2, window.devicePixelRatio || 1)
}

/** Koi in ink dots, drifting behind the greeting of an empty chat. */
export function Koi({ empty }: { empty: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const water = useRef<Water | null>(null)
  const greeting = useAnchor("greeting")
  const box = useAnchor("message-box")
  const ideas = useAnchor("ideas")
  // A project keeps its own fish; another project's are marked differently.
  const name = useApp((state) => state.project?.path ?? "")

  useEffect(() => {
    const made = new Water(host.current!)
    water.current = made
    return () => {
      made.destroy()
      water.current = null
    }
  }, [])

  useEffect(() => {
    water.current?.set({ empty, greeting, box, ideas, seed: seedOf(name) })
  }, [empty, greeting, box, ideas, name])

  return <div ref={host} className="koi" data-testid="koi" />
}

interface Wanted {
  empty: boolean
  greeting: HTMLElement | null
  box: HTMLElement | null
  /** The grid of ideas under the message box, while it is there. Its cards are its children. */
  ideas: HTMLElement | null
  seed: number
}

/** What the stylesheet says about the piece. */
interface Look {
  pitch: number
  narrowPitch: number
  scale: number
  ink: number
  gain: number
  paper: boolean
  inkColour: string
  home: Pond["home"]
}

/** Where a thing is inside the layer, as its text lies if it is text. */
function rectIn(element: Element, origin: DOMRect, text: boolean): Rect | null {
  let box = element.getBoundingClientRect()
  if (text) {
    const range = document.createRange()
    range.selectNodeContents(element)
    const tight = range.getBoundingClientRect()
    if (tight.width > 0 && tight.height > 0) box = tight
  }
  if (box.width < 1 || box.height < 1) return null
  return { left: box.left - origin.left, top: box.top - origin.top, right: box.right - origin.left, bottom: box.bottom - origin.top }
}

/**
 * The pond: three koi (fewer in the narrow column beside the editor) that
 * drift through the body of an empty chat. Each is a small drawing in tone
 * made again every frame, one sample to a dot, and put through a dot screen
 * (`drawDots`) on a grid fixed to the panel: a fish moving over it changes the size of the dots it passes
 * and never their places, so nothing shimmers.
 *
 * Round the greeting, the message box and the ideas the dots thin out, like
 * fish under frosted glass, and a fish that is mostly under them fades as a
 * whole, so no bright piece of it is left beside a card. Where one fish lies
 * over another, the lower one is held back round the upper, which reads as
 * the water between them. A key pressed in the message box is a tap on the
 * water: they dart away from the box and drift back when it is quiet. The
 * pointer they lean towards from a distance and shy from close by. When the
 * first message is sent they are off the nearest edge within a second, and
 * after that nothing here runs.
 */
class Water {
  private host: HTMLDivElement
  private canvas = document.createElement("canvas")
  private context: CanvasRenderingContext2D
  /** The drawing in tone that the dots are read from. */
  private plate: Plate = makePlate(0, 0)

  private wanted: Wanted = { empty: false, greeting: null, box: null, ideas: null, seed: 0 }
  private look: Look
  private pond: Pond = { width: 0, height: 0, box: null, pointer: null, home: { x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 } }
  private berths: Berth[] = []
  private fish: Fish[] = []
  private posed = makePose()

  /** The grid: how many dots, how large a cell is in CSS and in canvas pixels, and where the first one starts. */
  private cols = 0
  private rows = 0
  private pitch = 4.5
  private cell = 9
  private left = 0
  private top = 0
  /** How much of the ink shows at each dot (the glass round the words). */
  private veil = new Float32Array(0)
  private inkLevels = new Float32Array(0)
  /** The boxes of dots drawn last time, to be wiped before the next. */
  private drawn: Cells[] = []

  /** `away`: nothing to see and nothing running. `here`: in the pond. `leaving`: on their way out. */
  private state: "away" | "here" | "leaving" = "away"
  /** They have been in this pond before, so the next time they swim in instead of simply being there. */
  private seen = false
  private still = reducedMotion()
  private onScreen = false
  private asleep = false
  private frame = 0
  private last = 0
  private lastDrawn = 0
  private sleepTimer = 0
  private measureTimer = 0
  /** The panel is changing size, and the fish are out of sight until it has settled. */
  private adrift = false
  private settleTimer = 0
  private origin: DOMRect | null = null
  private originAt = 0

  private sizes: ResizeObserver
  private watcher: IntersectionObserver
  private stopTheme: () => void
  private cards: MutationObserver
  private unsubscribe: () => void

  constructor(host: HTMLDivElement) {
    this.host = host
    host.append(this.canvas)
    this.context = this.canvas.getContext("2d")!
    this.look = this.readLook()

    this.sizes = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === host)) this.resized()
      else this.measureSoon()
    })
    this.sizes.observe(host)
    this.watcher = new IntersectionObserver((entries) => {
      this.onScreen = entries.at(-1)?.isIntersecting ?? false
      this.sees()
    })
    this.watcher.observe(host)
    this.stopTheme = onThemeChange(() => this.restyle())
    // The ideas follow what the project has in it: other cards, other glass.
    this.cards = new MutationObserver(() => this.measureSoon())
    // Each change to what is typed is a key pressed in the message box. Sending empties it, which is not a tap.
    this.unsubscribe = useChat.subscribe((state, before) => {
      if (state.draft !== before.draft && state.draft !== "") this.tap()
    })

    window.addEventListener("pointermove", this.moved, { passive: true })
    window.addEventListener("pointerout", this.gone, { passive: true })
    window.addEventListener("blur", this.blurred)
    window.addEventListener("focus", this.focused)
    document.addEventListener("visibilitychange", this.sees)
    if (!document.hasFocus()) this.blurred()
  }

  destroy(): void {
    this.sizes.disconnect()
    this.watcher.disconnect()
    this.stopTheme()
    this.cards.disconnect()
    this.unsubscribe()
    window.removeEventListener("pointermove", this.moved)
    window.removeEventListener("pointerout", this.gone)
    window.removeEventListener("blur", this.blurred)
    window.removeEventListener("focus", this.focused)
    document.removeEventListener("visibilitychange", this.sees)
    window.clearTimeout(this.sleepTimer)
    window.clearTimeout(this.measureTimer)
    window.clearTimeout(this.settleTimer)
    if (this.frame) cancelAnimationFrame(this.frame)
    this.canvas.remove()
  }

  set(wanted: Wanted): void {
    const before = this.wanted
    this.wanted = wanted
    if (wanted.greeting !== before.greeting || wanted.box !== before.box || wanted.ideas !== before.ideas) {
      for (const element of [before.greeting, before.box, before.ideas]) if (element) this.sizes.unobserve(element)
      for (const element of [wanted.greeting, wanted.box, wanted.ideas]) if (element) this.sizes.observe(element)
      this.cards.disconnect()
      if (wanted.ideas) this.cards.observe(wanted.ideas, { childList: true })
      this.measure()
    }
    if (wanted.seed !== before.seed && this.state === "here") this.stock()
    if (wanted.empty !== before.empty) {
      if (wanted.empty) this.arrive()
      else this.depart()
    }
  }

  private readLook(): Look {
    const style = getComputedStyle(this.host)
    const number = (name: string, otherwise: number): number => {
      const value = Number.parseFloat(style.getPropertyValue(name))
      return Number.isFinite(value) ? value : otherwise
    }
    return {
      pitch: Math.max(2.5, number("--koi-pitch", 4.5)),
      narrowPitch: Math.max(2.5, number("--koi-pitch-narrow", 3.2)),
      scale: Math.max(0.2, number("--koi-scale", 1)),
      ink: number("--koi-ink", 0.62),
      gain: number("--koi-gain", 0.92),
      paper: number("--koi-paper", 1) === 1,
      inkColour: style.color,
      home: {
        x: number("--koi-home-x", 0.5),
        y: number("--koi-home-y", 0.5),
        rx: number("--koi-roam-x", 0.5),
        ry: number("--koi-roam-y", 0.5),
      },
    }
  }

  /** The theme changed, or the stylesheet's numbers did: take the colours and sizes again. */
  restyle(): void {
    const before = this.look
    this.look = this.readLook()
    this.pond.home = this.look.home
    const moved = (Object.keys(this.look.home) as (keyof Look["home"])[]).some((key) => this.look.home[key] !== before.home[key])
    if (this.look.pitch !== before.pitch || this.look.narrowPitch !== before.narrowPitch || this.look.scale !== before.scale || moved) {
      this.berths = []
      this.measure()
    } else if (!this.frame) this.draw()
  }

  /**
   * The panel is another size. When the editor opens or closes it slides
   * from one width to another over half a second, and a pond measured again
   * at each step of that would move its grid and change its fish as it went.
   * So the fish go out of sight at the first step, and nothing is measured
   * until the panel has been still for a moment; then they are back, in the
   * pond as it now is.
   */
  private resized(): void {
    const { width, height } = this.host.getBoundingClientRect()
    if (this.pond.width < 1 || this.state === "away") return this.measureSoon()
    if (!this.adrift && Math.abs(width - this.pond.width) < 0.5 && Math.abs(height - this.pond.height) < 0.5) return
    this.adrift = true
    delete this.host.dataset.shown
    this.sees()
    window.clearTimeout(this.settleTimer)
    this.settleTimer = window.setTimeout(this.settled, SETTLE_MS)
  }

  private settled = (): void => {
    const before = this.pond.width
    this.adrift = false
    this.measure()
    if (this.state !== "here") return
    if (Math.abs(this.pond.width - before) > before * ANOTHER_POND) this.stock()
    this.host.dataset.shown = ""
    this.draw()
    this.wake()
  }

  private measureSoon(): void {
    if (this.measureTimer || this.adrift) return
    this.measureTimer = window.setTimeout(() => {
      this.measureTimer = 0
      if (!this.adrift) this.measure()
    }, 50)
  }

  /** How large the pond is, where the grid sits in it, and where the glass is. */
  private measure(): void {
    const origin = this.host.getBoundingClientRect()
    this.origin = origin
    this.originAt = performance.now()
    if (origin.width < 1 || origin.height < 1) return
    const ratio = pixelRatio()
    const pitch = snapPitch(origin.width < NARROW ? this.look.narrowPitch : this.look.pitch, ratio)
    const grid = dotGrid(origin.width, origin.height, pitch)
    const cell = Math.round(pitch * ratio)
    if (grid.cols !== this.cols || grid.rows !== this.rows || cell !== this.cell || pitch !== this.pitch) {
      this.cols = grid.cols
      this.rows = grid.rows
      this.pitch = pitch
      this.cell = cell
      this.canvas.width = grid.cols * cell
      this.canvas.height = grid.rows * cell
      this.canvas.style.width = `${grid.cols * pitch}px`
      this.canvas.style.height = `${grid.rows * pitch}px`
      this.plate = makePlate(grid.cols, grid.rows)
      this.veil = new Float32Array(grid.cols * grid.rows)
      this.inkLevels = new Float32Array(grid.cols * grid.rows)
      this.drawn = []
    }
    this.left = grid.left
    this.top = grid.top
    this.canvas.style.left = `${grid.left}px`
    this.canvas.style.top = `${grid.top}px`

    const pond = this.pond
    const resized = Math.abs(pond.width - origin.width) > 0.5 || Math.abs(pond.height - origin.height) > 0.5
    pond.width = origin.width
    pond.height = origin.height
    pond.home = this.look.home
    pond.box = this.wanted.box ? rectIn(this.wanted.box, origin, false) : null

    this.glaze(origin)
    // A pond of another size holds other fish: the column beside the editor has fewer and smaller ones.
    const berths = school(pond.width, pond.height, this.look.scale)
    const same = berths.length === this.berths.length && berths.every((berth, i) => Math.abs(berth.length - this.berths[i]!.length) < 12)
    if (!same) {
      this.berths = berths
      if (this.state === "here") this.stock()
    } else if (resized && this.state === "here" && this.still) this.stock()
    if (!this.frame) this.draw()
  }

  /** Works out how clear the water is at every dot, from where the words, the message box and the ideas are. */
  private glaze(origin: DOMRect): void {
    const panes: Glass[] = []
    const add = (rect: Rect | null, kind: typeof WORDS): void => {
      if (!rect) return
      panes.push({
        rect: { left: rect.left - kind.pad, top: rect.top - kind.pad, right: rect.right + kind.pad, bottom: rect.bottom + kind.pad },
        radius: kind.radius,
        least: kind.least,
        reach: kind.reach,
      })
    }
    const { greeting, box, ideas } = this.wanted
    if (greeting && this.wanted.empty) {
      for (const child of greeting.children) {
        const words = child.tagName === "H2" || child.tagName === "P"
        add(rectIn(child, origin, words), words ? WORDS : MARK)
      }
    }
    if (box) add(rectIn(box, origin, false), BOX)
    if (ideas) for (const card of ideas.children) add(rectIn(card, origin, false), CARDS)

    this.pond.covered = panes.map((pane) => pane.rect)

    const { cols, rows, pitch, veil } = this
    veil.fill(1)
    const point = { x: 0, y: 0 }
    for (const pane of panes) {
      const single = [pane]
      const c0 = Math.max(0, Math.floor((pane.rect.left - pane.reach - this.left) / pitch))
      const c1 = Math.min(cols - 1, Math.ceil((pane.rect.right + pane.reach - this.left) / pitch))
      const r0 = Math.max(0, Math.floor((pane.rect.top - pane.reach - this.top) / pitch))
      const r1 = Math.min(rows - 1, Math.ceil((pane.rect.bottom + pane.reach - this.top) / pitch))
      for (let row = r0; row <= r1; row++) {
        point.y = this.top + (row + 0.5) * pitch
        for (let col = c0; col <= c1; col++) {
          point.x = this.left + (col + 0.5) * pitch
          const clear = clarity(point.x, point.y, single)
          const at = row * cols + col
          if (clear < veil[at]!) veil[at] = clear
        }
      }
    }
  }

  /** Puts the fish in the pond where it is first seen. */
  private stock(): void {
    const { pond } = this
    const make = (): Fish[] =>
      this.berths.map((berth, index) => makeKoi(this.wanted.seed + index * 7919 + 1, berth.length, berth.coat, this.spot(index), berth.heading))
    this.fish = make()
    if (!this.still) return
    // One still picture. Let them swim unseen until their bodies lie as a fish's does and each is whole in the
    // water and clear of the words; if that never quite happens, take the moment that came nearest to it.
    const steps = (count: number): void => {
      for (let step = 0; step < count; step++) for (const koi of this.fish) stepKoi(koi, STILL_STEP, pond, this.fish)
    }
    const least = Math.round(STILL_LEAST / STILL_STEP)
    const most = Math.round(STILL_MOST / STILL_STEP)
    steps(least)
    let best = least
    let lowest = this.amiss()
    for (let step = least; step < most && lowest > 0; step++) {
      steps(1)
      const amiss = this.amiss()
      if (amiss < lowest) {
        lowest = amiss
        best = step + 1
      }
    }
    if (lowest > 0) {
      // The same fish swim the same way again, so this is that moment.
      this.fish = make()
      steps(best)
    }
  }

  /** How far the fish are from making a good still picture: 0 when every one is whole in the water and clear of the glass. */
  private amiss(): number {
    const { width, height } = this.pond
    let amiss = 0
    for (const koi of this.fish) {
      const { points } = pose(koi, this.posed)
      let out = 0
      for (let i = 0; i < points.length; i += 2) {
        const x = points[i]!
        const y = points[i + 1]!
        if (x < STILL_EDGE || x > width - STILL_EDGE || y < STILL_EDGE || y > height - STILL_EDGE) out++
      }
      amiss += out / (points.length / 2) + Math.max(0, sunk(this.posed, this.clearAt) - 0.1)
    }
    return amiss
  }

  /** The chat is empty: the fish are there, or come back in if they were seen to leave. */
  private arrive(): void {
    if (this.pond.width < 1) this.measure()
    const { pond } = this
    if (this.state === "leaving") {
      this.fish.forEach((koi, i) => comeBack(koi, pond, this.spot(i)))
    } else {
      // The glass first: a still picture is taken with the fish clear of it.
      this.glaze(this.origin ?? this.host.getBoundingClientRect())
      this.stock()
      // The first time they are simply there. After they have been seen to leave, they are seen to come back.
      if (this.seen && !this.still) this.fish.forEach((koi, i) => enter(koi, pond, this.spot(i)))
    }
    this.seen = true
    this.state = "here"
    this.host.dataset.shown = ""
    this.glaze(this.origin ?? this.host.getBoundingClientRect())
    this.draw()
    this.wake()
  }

  /** Where a fish starts: its berth, set inside the water the fish keep to. */
  private spot(index: number): { x: number; y: number } {
    const berth = this.berths[index]
    const { width, height, home } = this.pond
    return {
      x: (home.x + ((berth?.x ?? 0.5) - 0.5) * 2 * home.rx) * width,
      y: (home.y + ((berth?.y ?? 0.5) - 0.5) * 2 * home.ry) * height,
    }
  }

  /** The first message has been sent. */
  private depart(): void {
    if (this.state !== "here") return
    if (!this.able()) return this.finish()
    this.state = "leaving"
    for (const koi of this.fish) leave(koi, this.pond)
    // The greeting has gone with the message: nothing to keep clear of where it was.
    this.glaze(this.origin ?? this.host.getBoundingClientRect())
    this.wake()
  }

  /** Every fish is out of sight: wipe the water and stop. */
  private finish(): void {
    this.state = "away"
    delete this.host.dataset.shown
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.last = 0
    this.fish = []
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.drawn = []
  }

  private tap(): void {
    if (this.state !== "here" || this.still) return
    for (const koi of this.fish) startle(koi, this.pond)
    this.wake()
  }

  private able(): boolean {
    return !this.still && !this.adrift && this.onScreen && !this.asleep && !document.hidden
  }

  private wake(): void {
    if (!this.frame && this.state !== "away" && this.able()) this.frame = requestAnimationFrame(this.tick)
  }

  /** Whether it can be seen has changed: go on, or hold still where they are. */
  private sees = (): void => {
    if (this.able()) {
      this.wake()
    } else {
      if (this.frame) cancelAnimationFrame(this.frame)
      this.frame = 0
      this.last = 0
      // Fish that were leaving when the window was put away are simply gone when it is back.
      if (this.state === "leaving") this.finish()
    }
  }

  private blurred = (): void => {
    window.clearTimeout(this.sleepTimer)
    this.sleepTimer = window.setTimeout(() => {
      this.asleep = true
      this.sees()
    }, BACKGROUND_MS)
  }

  private focused = (): void => {
    window.clearTimeout(this.sleepTimer)
    this.asleep = false
    this.sees()
  }

  private moved = (event: PointerEvent): void => {
    if (this.state !== "here") return
    const now = performance.now()
    if (!this.origin || now - this.originAt > 500) {
      this.origin = this.host.getBoundingClientRect()
      this.originAt = now
    }
    const x = event.clientX - this.origin.left
    const y = event.clientY - this.origin.top
    if (this.pond.pointer) {
      this.pond.pointer.x = x
      this.pond.pointer.y = y
    } else this.pond.pointer = { x, y }
  }

  private gone = (event: PointerEvent): void => {
    if (!event.relatedTarget) this.pond.pointer = null
  }

  private tick = (now: number): void => {
    this.frame = 0
    const seconds = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60
    this.last = now
    for (const koi of this.fish) stepKoi(koi, seconds, this.pond, this.fish)
    if (this.state === "leaving" && this.fish.every((koi) => isGone(koi, this.pond, koi.length * FIN_ROOM))) return this.finish()
    if (now - this.lastDrawn >= FRAME_MS - 4) {
      this.lastDrawn = now
      this.draw()
    }
    if (this.able()) this.frame = requestAnimationFrame(this.tick)
    else this.last = 0
  }

  /** How much of the ink shows at a place in the pond: the glass, read off the grid. */
  private clearAt = (x: number, y: number): number => {
    const col = Math.floor((x - this.left) / this.pitch)
    const row = Math.floor((y - this.top) / this.pitch)
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return 1
    return this.veil[row * this.cols + col]!
  }

  /** Paints every fish in tone, one sample to a dot, then prints the boxes they are in as dots. */
  private draw(): void {
    const { context, plate, cols, rows, cell, pitch, fish } = this
    if (cols < 1 || rows < 1) return
    // Wipe what was printed last time, with a dot's room to spare.
    for (const box of this.drawn) {
      context.clearRect((box.left - 1) * cell, (box.top - 1) * cell, (box.right - box.left + 2) * cell, (box.bottom - box.top + 2) * cell)
      for (let row = box.top; row < box.bottom; row++) {
        plate.ink.fill(0, row * cols + box.left, row * cols + box.right)
      }
    }
    this.drawn = []
    if (this.state === "away" || fish.length === 0) return

    const screen = { left: this.left, top: this.top, pitch }
    const boxes: Cells[] = []
    for (const koi of fish) {
      pose(koi, this.posed)
      // A fish that is mostly under glass is printed fainter all over, so no tuft of it is left bright beside the glass.
      const strength = showing(sunk(this.posed, this.clearAt))
      // Each fish after the first may lie over another, and clears a little water round itself where it does.
      const box = paint(plate, koi, this.posed, screen, coatOf(koi, this.look.paper), strength, boxes.length > 0)
      if (!box) continue
      // Fish that overlap are printed as one box, so no dot is drawn twice.
      let merged = box
      for (let i = boxes.length - 1; i >= 0; i--) {
        const other = boxes[i]!
        if (other.left < merged.right && merged.left < other.right && other.top < merged.bottom && merged.top < other.bottom) {
          merged = {
            left: Math.min(merged.left, other.left),
            top: Math.min(merged.top, other.top),
            right: Math.max(merged.right, other.right),
            bottom: Math.max(merged.bottom, other.bottom),
          }
          boxes.splice(i, 1)
          i = boxes.length
        }
      }
      boxes.push(merged)
    }

    const { veil, inkLevels, look } = this
    for (const box of boxes) {
      const width = box.right - box.left
      const height = box.bottom - box.top
      for (let row = 0; row < height; row++) {
        const from = (box.top + row) * cols + box.left
        for (let col = 0; col < width; col++) {
          inkLevels[row * width + col] = plate.ink[from + col]! * veil[from + col]!
        }
      }
      const where = { pitch: cell, left: box.left * cell, top: box.top * cell, gain: look.gain }
      context.globalAlpha = look.ink
      context.fillStyle = look.inkColour
      drawDots(context, inkLevels, width, height, where)
    }
    context.globalAlpha = 1
    this.drawn = boxes
  }
}
