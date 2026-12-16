import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { Tick02Icon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { useApp } from "@/store/app"

import { RollingText, useChangeRoll } from "./RollingText"
import { Icon } from "./ui"

/** How long "Exported" stays before the button is Export again. */
const DONE_MS = 2000

/** Frames feeding out through a slot, over and over, at `Icon`'s size and weight. */
function FeedIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={size <= 14 ? 2.4 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-(--icon) shrink-0 overflow-visible"
      style={{ "--icon": `${size}px` } as CSSProperties}
    >
      <defs>
        {/* Below the slot: the frame is only seen once it has come through. */}
        <clipPath id="export-feed-clip">
          <rect x="0" y="7" width="24" height="18" />
        </clipPath>
      </defs>
      <path d="M3 6H21" />
      <g clipPath="url(#export-feed-clip)">
        <rect className="feed-frame" x="6.5" y="8.5" width="11" height="11.5" rx="2" />
      </g>
    </svg>
  )
}

/**
 * Export, in the title bar. While an export runs it says how far along it is,
 * with a frame feeding out of a slot; when one finishes it says so with a tick
 * for a moment. It always opens the export dialog, and it stays ink.
 */
export function ExportButton() {
  const status = useApp((state) => state.render.status)
  const percent = useApp((state) => (state.render.status === "running" ? Math.round(state.render.percent) : 0))
  const openDialog = useApp((state) => state.openDialog)
  const roll = useChangeRoll(percent)

  // "Exported" only for an export seen to finish, and only for a moment.
  const [seen, setSeen] = useState(status)
  const [finished, setFinished] = useState(false)
  if (seen !== status) {
    setSeen(status)
    setFinished(seen === "running" && status === "done")
  }
  useEffect(() => {
    if (!finished) return
    const timer = window.setTimeout(() => setFinished(false), DONE_MS)
    return () => window.clearTimeout(timer)
  }, [finished])

  const state = status === "running" ? "running" : finished ? "done" : "idle"
  // Labels fade in when the state changes, not when the window first draws.
  const [last, setLast] = useState(state)
  const [changed, setChanged] = useState(false)
  if (last !== state) {
    setLast(state)
    setChanged(true)
  }
  const arrive = changed && "animate-in fade-in-0 duration-200"

  // The label's width is measured so the button can ease between them rather than snap.
  const inner = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  const [easing, setEasing] = useState(false)
  useLayoutEffect(() => {
    const node = inner.current
    if (!node) return
    const measure = (): void => setWidth(node.getBoundingClientRect().width)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (width === null || easing) return
    const frame = requestAnimationFrame(() => setEasing(true))
    return () => cancelAnimationFrame(frame)
  }, [width, easing])

  return (
    <Button className="no-drag px-4" data-testid="export" data-state={state} onClick={() => openDialog("export")}>
      <span
        className={cn("flex overflow-x-clip", easing && "transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]")}
        style={{ width: width ?? undefined }}
      >
        <span ref={inner} className="flex w-max shrink-0 items-center gap-1.5">
          {state === "running" ? (
            <span key="running" className={cn("flex items-center gap-1.5", arrive)}>
              <FeedIcon />
              <span>
                Exporting <RollingText text={String(percent)} roll={roll} className="tabular" />%
              </span>
            </span>
          ) : state === "done" ? (
            <span key="done" className={cn("flex items-center gap-1.5", arrive)}>
              <Icon icon={Tick02Icon} size={16} />
              Exported
            </span>
          ) : (
            <span key="idle" className={cn(arrive)}>
              Export
            </span>
          )}
        </span>
      </span>
    </Button>
  )
}
