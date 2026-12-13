import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * A short row of mutually exclusive choices. The chosen one sits on a raised
 * thumb that slides to wherever the choice goes.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  testid,
}: {
  value: T
  options: { value: T; label: ReactNode; hint?: string }[]
  onChange: (value: T) => void
  label: string
  className?: string
  /** Each choice gets `testid-value`. */
  testid?: string
}) {
  const group = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null)
  // The thumb is placed before it is allowed to slide, so it doesn't fly in from the corner.
  const [sliding, setSliding] = useState(false)

  const measure = useRef((): void => {})
  measure.current = () => {
    const chosen = group.current?.querySelector<HTMLElement>('[aria-checked="true"]')
    const next = chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null
    setThumb((current) => (current && next && current.left === next.left && current.width === next.width ? current : next))
  }
  // After every render: a label can change width without the choice changing.
  useLayoutEffect(() => measure.current())
  useEffect(() => {
    const node = group.current
    if (!node) return
    const observer = new ResizeObserver(() => measure.current())
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!thumb || sliding) return
    const frame = requestAnimationFrame(() => setSliding(true))
    return () => cancelAnimationFrame(frame)
  }, [thumb, sliding])

  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      className={cn("relative flex gap-0.5 rounded-full bg-muted p-0.5", className)}
      onKeyDown={(event) => {
        // Arrow keys move the choice, as they do in a native radio group.
        const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0
        if (step === 0) return
        event.preventDefault()
        const index = options.findIndex((option) => option.value === value)
        const next = options[(index + step + options.length) % options.length]
        if (!next) return
        onChange(next.value)
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')
        buttons[(index + step + options.length) % options.length]?.focus()
      }}
    >
      {thumb && (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-0.5 left-0 rounded-full bg-card shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-foreground/15 dark:shadow-none",
            sliding && "transition-[translate,width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
          )}
          style={{ width: thumb.width, translate: `${thumb.left}px 0` }}
        />
      )}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          title={option.hint}
          data-testid={testid ? `${testid}-${option.value}` : undefined}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
            option.value === value ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
