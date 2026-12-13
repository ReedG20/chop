import { useEffect, useState } from "react"

/**
 * True while files from outside the app are being dragged over the window.
 *
 * Listens on the window in the capture phase, so it hears the drop even when a
 * drop target inside (the media bin, the timeline) handles the event and stops
 * it from bubbling.
 */
export function useFileDrag(): boolean {
  const [active, setActive] = useState(false)

  useEffect(() => {
    const over = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes("Files")) setActive(true)
    }
    // No related target means the pointer left the window, or the drag was cancelled.
    const leave = (event: DragEvent): void => {
      if (event.relatedTarget === null) setActive(false)
    }
    const end = (): void => setActive(false)

    window.addEventListener("dragenter", over, true)
    window.addEventListener("dragover", over, true)
    window.addEventListener("dragleave", leave, true)
    window.addEventListener("drop", end, true)
    window.addEventListener("dragend", end, true)
    return () => {
      window.removeEventListener("dragenter", over, true)
      window.removeEventListener("dragover", over, true)
      window.removeEventListener("dragleave", leave, true)
      window.removeEventListener("drop", end, true)
      window.removeEventListener("dragend", end, true)
    }
  }, [])

  return active
}
