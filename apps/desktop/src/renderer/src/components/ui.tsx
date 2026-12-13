import type { ComponentProps, CSSProperties, ReactNode } from "react"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

import markSmall from "@/assets/brand/chop-mark-small.svg"
import mark from "@/assets/brand/chop-mark.svg"
import { useApp } from "@/store/app"

/**
 * Every icon in Chop goes through here so they share one weight. Hugeicons are
 * drawn on a 24px grid with a 1.5px line; Chop shows them a little larger and
 * heavier than that default so they hold their own next to Allo.
 *
 * The size is set with a `size-` class, not just the attribute, because shadcn's
 * Button resets any svg without one to 16px.
 */
export function Icon({
  icon,
  size = 18,
  className,
  strokeWidth,
}: {
  icon: IconSvgElement
  size?: number
  className?: string
  strokeWidth?: number
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      // Small icons need a heavier line to read at the same weight as large ones.
      strokeWidth={strokeWidth ?? (size <= 14 ? 2.4 : 2)}
      className={cn("size-(--icon) shrink-0", className)}
      style={{ "--icon": `${size}px` } as CSSProperties}
    />
  )
}

/** The Chop seal. The detailed drawing is used large; small sizes get the simplified one. */
export function Seal({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <img
      src={size >= 48 ? mark : markSmall}
      width={size}
      height={size}
      alt=""
      draggable={false}
      className={cn("shrink-0 select-none", className)}
    />
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="ml-1 rounded-[5px] bg-background/15 px-1 py-px font-sans text-2xs tracking-wide opacity-80">
      {children}
    </kbd>
  )
}

/**
 * An icon-only button. It carries a tooltip that names it, with its shortcut,
 * unless the icon already says it all (play, mute, add, zoom): pass
 * `tooltip={false}` for those and the label is kept for screen readers only.
 */
export function IconButton({
  icon,
  label,
  shortcut,
  size = "icon",
  iconSize = 18,
  active = false,
  tooltip = true,
  className,
  side = "bottom",
  ...props
}: {
  icon: IconSvgElement
  label: string
  shortcut?: string
  iconSize?: number
  active?: boolean
  tooltip?: boolean
  side?: "top" | "bottom" | "left" | "right"
} & Omit<ComponentProps<typeof Button>, "children">) {
  const shared = {
    variant: "ghost" as const,
    size,
    "aria-label": label,
    "aria-pressed": active || undefined,
    className: cn(
      // A rounded square, where a button with a label is a pill.
      "no-drag rounded-[32%] text-muted-foreground hover:text-foreground",
      active && "bg-muted text-foreground",
      className
    ),
    ...props,
  }
  if (!tooltip) {
    return (
      <Button {...shared}>
        <Icon icon={icon} size={iconSize} />
      </Button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<Button {...shared} />}>
        <Icon icon={icon} size={iconSize} />
      </TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

export function Toaster() {
  const toasts = useApp((state) => state.toasts)
  const dismiss = useApp((state) => state.dismissToast)
  return (
    <div
      className="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center gap-2"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          data-testid="toast"
          className="pointer-events-auto flex max-w-full items-start gap-3 rounded-2xl bg-foreground py-2.5 pr-2 pl-4 text-sm text-background shadow-xl animate-in fade-in-0 slide-in-from-bottom-2"
        >
          {toast.kind === "error" && <span className="mt-[7px] size-1.5 shrink-0 rounded-[2px] bg-seal" aria-hidden />}
          <span className="selectable min-w-0 py-0.5 leading-snug">{toast.text}</span>
          {toast.action && (
            <button
              className="shrink-0 rounded-lg px-2 py-0.5 font-medium underline underline-offset-3 hover:bg-background/15"
              onClick={() => {
                toast.action?.run()
                dismiss(toast.id)
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button
            aria-label="Dismiss"
            className="shrink-0 rounded-lg p-1 opacity-60 hover:bg-background/15 hover:opacity-100"
            onClick={() => dismiss(toast.id)}
          >
            <Icon icon={Cancel01Icon} size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}

/** A label and its control, stacked, for dialogs and the inspector. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}
