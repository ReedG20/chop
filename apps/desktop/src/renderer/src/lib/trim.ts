import { create } from "zustand"

import type { Clip } from "@workspace/composition"

/** A clip edge being dragged on the timeline, as it stands at this moment of the drag. */
export interface Trim {
  clip: Clip
  edge: "start" | "end"
  start: number
  length: number
  mediaStart: number
}

/**
 * The trim in progress, if any. The timeline writes it and the preview shows
 * the frame it lands on, so only those two redraw as the edge moves.
 */
export const useTrim = create<{ trim: Trim | null }>(() => ({ trim: null }))
