import { describe, expect, it } from "vitest"

import { GAP, layout, STRIP_HEIGHT, TITLE_BAR, type LayoutInput, type Pane } from "./layout"

const base: LayoutInput = {
  width: 1480,
  height: 920,
  editing: false,
  watchable: false,
  minimized: false,
  aspect: 16 / 9,
  chatWidth: 380,
  sideWidth: 264,
  timelineHeight: 312,
  watchWidth: null,
  slot: null,
}

const rightOf = (pane: Pane): number => pane.left + pane.width
const bottomOf = (pane: Pane): number => pane.top + pane.height

describe("layout", () => {
  it("gives a new project's window to the conversation", () => {
    const result = layout(base)
    expect(result.arrangement).toBe("chat")
    expect(result.chat).toEqual({ left: GAP, top: TITLE_BAR, width: 1480 - GAP * 2, height: 920 - TITLE_BAR - GAP, shown: true })
    // The rest waits past the right edge.
    for (const pane of [result.preview, result.timeline, result.side]) {
      expect(pane.shown).toBe(false)
      expect(pane.left).toBeGreaterThan(1480)
    }
  })

  it("puts the preview and its strip beside the chat once there is something to watch", () => {
    const result = layout({ ...base, watchable: true })
    expect(result.arrangement).toBe("watch")
    expect(result.preview.shown && result.timeline.shown).toBe(true)
    expect(result.side.shown).toBe(false)
    // One column on the right, a gap away from the chat and from each other.
    expect(result.preview.left).toBe(rightOf(result.chat) + GAP)
    expect(result.timeline.left).toBe(result.preview.left)
    expect(result.timeline.top).toBe(bottomOf(result.preview) + GAP)
    expect(result.timeline.height).toBe(STRIP_HEIGHT)
    expect(rightOf(result.preview)).toBe(1480 - GAP)
    expect(bottomOf(result.timeline)).toBe(920 - GAP)
  })

  it("sizes the preview column to the picture, and leaves the chat the larger share", () => {
    const tall = layout({ ...base, watchable: true, aspect: 9 / 16 })
    const wide = layout({ ...base, watchable: true, aspect: 16 / 9 })
    expect(tall.preview.width).toBeLessThan(wide.preview.width)
    // A phone video's column is about as wide as the picture at the height it has.
    expect(tall.preview.width).toBeCloseTo((tall.preview.height - 32) * (9 / 16) + 32, -1)
    expect(wide.chat.width).toBeGreaterThanOrEqual(400)
    expect(wide.preview.width).toBeLessThanOrEqual((1480 - GAP * 2) * 0.56)
  })

  it("keeps a width the person dragged the preview to, within what the window allows", () => {
    expect(layout({ ...base, watchable: true, watchWidth: 500 }).preview.width).toBe(500)
    const small = layout({ ...base, width: 1040, watchable: true, watchWidth: 2000 })
    expect(small.chat.width).toBe(400)
    expect(layout({ ...base, watchable: true, watchWidth: 10 }).preview.width).toBe(340)
  })

  it("tucks a minimised preview into the title bar and gives the chat the window back", () => {
    const slot = { left: 1200, top: 12, width: 40, height: 24 }
    const result = layout({ ...base, watchable: true, minimized: true, slot })
    expect(result.arrangement).toBe("mini")
    expect(result.preview).toEqual({ ...slot, shown: true })
    expect(result.chat.width).toBe(1480 - GAP * 2)
    expect(result.timeline.shown).toBe(false)
    // Minimising means nothing until there is a preview to minimise.
    expect(layout({ ...base, minimized: true }).arrangement).toBe("chat")
  })

  it("lays the editor out as four panels with the timeline under the preview", () => {
    const result = layout({ ...base, editing: true })
    expect(result.arrangement).toBe("edit")
    expect(result.chat.width).toBe(380)
    expect(result.preview.left).toBe(rightOf(result.chat) + GAP)
    expect(result.side.left).toBe(rightOf(result.preview) + GAP)
    expect(rightOf(result.side)).toBe(1480 - GAP)
    expect(result.timeline.top).toBe(bottomOf(result.preview) + GAP)
    expect(result.timeline.left).toBe(result.preview.left)
    expect(rightOf(result.timeline)).toBe(1480 - GAP)
    expect(result.timeline.height).toBe(312)
    // The editor opens whether or not there is anything to watch yet.
    expect(layout({ ...base, editing: true, watchable: true, minimized: true }).arrangement).toBe("edit")
  })

  it("fits stored sizes from a bigger window into the smallest one", () => {
    const result = layout({ ...base, width: 1040, height: 640, editing: true, chatWidth: 620, sideWidth: 420, timelineHeight: 700 })
    expect(result.chat.width).toBe(460)
    expect(result.side.width).toBe(220)
    expect(result.timeline.height).toBe(640 - TITLE_BAR - 220)
    expect(result.preview.width).toBeGreaterThan(300)
    expect(result.preview.height).toBeGreaterThan(150)
  })
})
