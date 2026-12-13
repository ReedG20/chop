import { create } from "zustand"

/**
 * Where a file being dragged over the window would go. Dropped on the message
 * box it is attached to that message; anywhere else it joins the project's media.
 */
export const useDrop = create<{ overMessage: boolean }>()(() => ({ overMessage: false }))
