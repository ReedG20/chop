import {
  createContext,
  useContext,
  useEffectEvent,
  useLayoutEffect,
  type RefObject,
} from "react"

// Only the frontmost layer owns the window's single AppKit glass view. A task
// can cover a still-mounted page, and a command menu can cover either one.
export const GlassContext = createContext<{
  layer: "workspace" | "task" | "menu" | "quote"
  theme: string
}>({ layer: "workspace", theme: "dark" })

// Menus and quotes still use a backing. The native search field sits above
// the page, where it can sample the actual scroll surface with no cutout.
function opening(rect: DOMRect, radius: number, parent: DOMRect) {
  const x = rect.x - parent.x
  const y = rect.y - parent.y
  const w = rect.width - 2 * radius
  const h = rect.height - 2 * radius
  const arc = "a" + radius + " " + radius + " 0 0 1 "
  return `path(evenodd, "M0 0 H${parent.width} V${parent.height} H0 Z
    M${x + radius} ${y} h${w} ${arc}${radius} ${radius}
    v${h} ${arc}-${radius} ${radius} h${-w} ${arc}-${radius} -${radius}
    v${-h} ${arc}${radius} -${radius} Z")`.replaceAll("\n", " ")
}

export function useGlass(
  ref: RefObject<HTMLElement | null>,
  target: "menu" | "field" | "quote",
  search?: {
    id: string
    placeholder: string
    label: string
    maxLength?: number
    value: string
    mounted: (active: boolean) => void
    revision: () => number
  }
) {
  const getSearch = useEffectEvent(() => search)
  const { layer, theme } = useContext(GlassContext)
  useLayoutEffect(() => {
    const place = window.chop.glass
    const element = ref.current
    const main = document.querySelector("main")
    if (!place || !element || !main) return
    const owner =
      target !== "field"
        ? target
        : element.closest(".task-page")
          ? "task"
          : "workspace"
    if (layer !== owner) return
    const surface = element.closest(".preview, .surface")
    const scroller = element.closest(
      ".library, .style-browser, .stylebook, .speech"
    )
    const details = element.closest("details")
    let frame = 0
    let revision = 0
    let last = ""
    const clear = () => {
      revision++
      delete document.documentElement.dataset.glass
      document.documentElement.style.removeProperty("--glass-opening")
      void place(null)
    }
    const update = () => {
      const rect = element.getBoundingClientRect()
      const bounds = main.getBoundingClientRect()
      const viewport = scroller?.getBoundingClientRect()
      if (
        [scroller, surface].some((el) =>
          el?.getAnimations().some((a) => a.playState === "running")
        )
      ) {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(update)
      }
      // Never let the glass peek through rows outside a scrolled pane.
      if (
        !rect.width ||
        !rect.height ||
        (details && !details.open) ||
        (viewport && (rect.top < viewport.top || rect.bottom > viewport.bottom))
      ) {
        if (last) clear()
        last = ""
        return
      }
      const radius = Math.min(
        parseFloat(getComputedStyle(element).borderRadius),
        rect.height / 2
      )
      const path = target === "field" ? "" : opening(rect, radius, bounds)
      const key = path || [rect.x, rect.y, rect.width, rect.height].join(",")
      if (last === key) return
      last = key
      const token = ++revision
      const { x, y, width, height } = rect
      const root = document.documentElement
      const apply = () => {
        if (path) root.style.setProperty("--glass-opening", path)
        root.dataset.glass = target
      }
      if (root.dataset.glass) apply()
      const options = getSearch()
      void place({
        x,
        y,
        width,
        height,
        radius,
        dark: theme === "dark",
        search: options && {
          id: options.id,
          revision: options.revision(),
          placeholder: options.placeholder,
          label: options.label,
          maxLength: options.maxLength,
          value: options.value,
          focused: element.matches(":focus-within"),
        },
      }).then((shown) => {
        if (token !== revision) return
        options?.mounted(shown)
        if (!shown) clear()
        else if (!root.dataset.glass) apply()
      })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    observer.observe(main)
    if (surface) observer.observe(surface)
    if (scroller) observer.observe(scroller)
    scroller?.addEventListener("scroll", update)
    details?.addEventListener("toggle", update)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      scroller?.removeEventListener("scroll", update)
      details?.removeEventListener("toggle", update)
      clear()
    }
  }, [
    ref,
    target,
    layer,
    theme,
    search?.id,
    search?.placeholder,
    search?.label,
    search?.maxLength,
  ])
}
