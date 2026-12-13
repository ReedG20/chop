/**
 * Where every panel of a project window sits.
 *
 * The window opens as a conversation. The preview joins it once there is
 * something to watch, with a strip under it that hints at the timeline, and
 * the strip opens into the full editor. Each of those is the same four panels
 * in different places, so moving between them is a matter of sliding and
 * resizing panels that stay alive, never of swapping one screen for another.
 */

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface Pane extends Rect {
  /** False when the panel is parked off the edge of the window, waiting. */
  shown: boolean
}

/**
 * - `chat`: nothing to watch yet, the conversation has the window.
 * - `watch`: the conversation with the preview and the strip beside it.
 * - `mini`: the preview tucked into the title bar to leave the conversation alone.
 * - `edit`: the full editor.
 */
export type Arrangement = "chat" | "watch" | "mini" | "edit"

export interface LayoutInput {
  width: number
  height: number
  editing: boolean
  /** Whether the composition has anything to show. */
  watchable: boolean
  minimized: boolean
  /** Width over height of the composition. */
  aspect: number
  /** Sizes the person has dragged panels to. They are clamped here, not where they are stored. */
  chatWidth: number
  sideWidth: number
  timelineHeight: number
  /** The preview column beside the chat, or null to size it to the picture. */
  watchWidth: number | null
  /** Where the minimised preview sits in the title bar, once that has been measured. */
  slot: Rect | null
}

export interface Layout {
  arrangement: Arrangement
  chat: Pane
  preview: Pane
  /** The strip while watching, the whole timeline while editing. */
  timeline: Pane
  side: Pane
  /** The resolved sizes and how far each may be dragged. */
  chatWidth: number
  sideWidth: number
  timelineHeight: number
  watchWidth: number
  limits: {
    chat: [number, number]
    side: [number, number]
    timeline: [number, number]
    watch: [number, number]
  }
}

export const TITLE_BAR = 48
export const GAP = 6
/** The strip under the preview: a small map of the timeline over one row of controls. */
export const STRIP_HEIGHT = 92
/** The shortest the timeline can be and still show its toolbar, ruler and two lanes. */
export const MIN_TIMELINE = 200
/** The space the preview keeps around the picture. */
export const STAGE_PAD = 16

const MIN_CHAT = 300
const MIN_SIDE = 220
/** The conversation is the main thing while watching: it never gets less than this. */
const MIN_CHAT_WATCHING = 400
const MIN_WATCH = 340

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

export function layout(input: LayoutInput): Layout {
  const { width, height, aspect } = input
  const left = GAP
  const right = width - GAP
  const top = TITLE_BAR
  const bottom = height - GAP
  const areaWidth = right - left
  const areaHeight = bottom - top

  // The editor's sizes. Stored ones may come from a window bigger than this one.
  const maxChat = Math.max(MIN_CHAT, Math.min(620, width - 580))
  const chatWidth = clamp(input.chatWidth, MIN_CHAT, maxChat)
  const maxSide = Math.max(MIN_SIDE, Math.min(420, width - chatWidth - 380))
  const sideWidth = clamp(input.sideWidth, MIN_SIDE, maxSide)
  const maxTimeline = Math.max(MIN_TIMELINE, height - TITLE_BAR - 220)
  const timelineHeight = clamp(input.timelineHeight, MIN_TIMELINE, maxTimeline)

  // Beside the chat the preview is as wide as its picture needs at the height
  // it has, so a phone video gets a narrow column and a wide one gets more.
  const watchHeight = areaHeight - STRIP_HEIGHT - GAP
  const fitted = (watchHeight - STAGE_PAD * 2) * aspect + STAGE_PAD * 2
  const maxWatch = Math.max(MIN_WATCH, areaWidth - GAP - MIN_CHAT_WATCHING)
  const watchWidth = Math.round(
    input.watchWidth === null
      ? clamp(fitted, MIN_WATCH, Math.min(maxWatch, areaWidth * 0.56))
      : clamp(input.watchWidth, MIN_WATCH, maxWatch)
  )

  const arrangement: Arrangement = input.editing
    ? "edit"
    : !input.watchable
      ? "chat"
      : input.minimized
        ? "mini"
        : "watch"

  const limits: Layout["limits"] = {
    chat: [MIN_CHAT, maxChat],
    side: [MIN_SIDE, maxSide],
    timeline: [MIN_TIMELINE, maxTimeline],
    watch: [MIN_WATCH, maxWatch],
  }
  const sizes = { chatWidth, sideWidth, timelineHeight, watchWidth, limits }

  if (arrangement === "edit") {
    const column = left + chatWidth + GAP
    const upper = areaHeight - timelineHeight - GAP
    return {
      arrangement,
      chat: { left, top, width: chatWidth, height: areaHeight, shown: true },
      preview: { left: column, top, width: right - column - sideWidth - GAP, height: upper, shown: true },
      side: { left: right - sideWidth, top, width: sideWidth, height: upper, shown: true },
      timeline: { left: column, top: bottom - timelineHeight, width: right - column, height: timelineHeight, shown: true },
      ...sizes,
    }
  }

  // Everything that is not in view waits just past the right edge, at the size
  // it will have, so it slides in rather than growing out of nothing.
  const parked = width + GAP
  const side: Pane = { left: parked, top, width: sideWidth, height: watchHeight, shown: false }
  const strip = { top: bottom - STRIP_HEIGHT, width: watchWidth, height: STRIP_HEIGHT }

  if (arrangement === "watch") {
    const column = right - watchWidth
    return {
      arrangement,
      chat: { left, top, width: column - GAP - left, height: areaHeight, shown: true },
      preview: { left: column, top, width: watchWidth, height: watchHeight, shown: true },
      timeline: { left: column, ...strip, shown: true },
      side,
      ...sizes,
    }
  }

  const chat: Pane = { left, top, width: areaWidth, height: areaHeight, shown: true }
  const timeline: Pane = { left: parked, ...strip, shown: false }
  if (arrangement === "mini") {
    // Until the title bar has been measured, a guess at where its chip will be.
    const slot = input.slot ?? { left: width - 260, top: 12, width: 24 * Math.min(Math.max(aspect, 0.6), 1.8), height: 24 }
    return { arrangement, chat, preview: { ...slot, shown: true }, timeline, side, ...sizes }
  }
  return {
    arrangement,
    chat,
    preview: { left: parked, top, width: watchWidth, height: watchHeight, shown: false },
    timeline,
    side,
    ...sizes,
  }
}
