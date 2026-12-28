import { useLayoutEffect, useRef, useState } from "react"
import { ArrowDown01Icon, CornerDownLeftIcon } from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { MediaChange } from "./library"
import "./media-details.css"

// Matches the native popover that macOS shows.
export function MediaDetails({
  name,
  project,
  projects,
  anchor,
  done,
}: {
  name: string
  project: string
  projects: string[]
  anchor: HTMLElement | null
  done: (change: MediaChange | null) => void
}) {
  const popover = useRef<HTMLFormElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [error, warn] = useState("")
  useLayoutEffect(() => {
    popover.current!.showPopover({ source: anchor ?? undefined })
    field.current!.select()
  }, [anchor])
  function finish(change: MediaChange | null) {
    // Closing first returns focus to the button that opened the popover.
    popover.current?.hidePopover()
    done(change)
  }
  return (
    <form
      ref={popover}
      popover="auto"
      className="floating media-popover"
      role="dialog"
      aria-labelledby="media-details-title"
      noValidate
      // Escape or a click outside closes the popover without saving.
      onToggle={(e) => {
        if (e.newState === "closed") done(null)
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const title = field.current!.value.trim()
        const issue = !title
          ? "Enter a name"
          : /[\\/]/.test(title)
            ? "Names can’t include slashes"
            : title.length > 255
              ? "Use 255 characters or fewer"
              : ""
        warn(issue)
        if (issue) return field.current!.select()
        finish({
          title,
          to: new FormData(e.currentTarget).get("project") as string,
        })
      }}
    >
      <h2 id="media-details-title">Media details</h2>
      <label htmlFor="media-details-name">Name</label>
      <input
        ref={field}
        id="media-details-name"
        defaultValue={name}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={!!error}
        aria-describedby={error ? "media-details-error" : undefined}
        onChange={() => warn("")}
      />
      {error && (
        <small id="media-details-error" role="alert">
          {error}
        </small>
      )}
      <label htmlFor="media-details-project">Project</label>
      <div className="media-project">
        <select
          id="media-details-project"
          name="project"
          defaultValue={project}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            // Save, as in the name field. Space and the arrows open the list.
            e.preventDefault()
            popover.current!.requestSubmit()
          }}
        >
          {projects.map((p) => (
            <option key={p} value={p}>
              {p || "Global media"}
            </option>
          ))}
        </select>
        <Icon icon={ArrowDown01Icon} size={14} />
      </div>
      <div className="media-actions">
        <button type="button" onClick={() => finish({ to: null })}>
          Remove
        </button>
        <button type="submit">
          Done <Icon icon={CornerDownLeftIcon} size={14} />
        </button>
      </div>
    </form>
  )
}
