import { useEffect, useState } from "react"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

import { CANVAS_PRESETS, type CanvasPreset } from "@shared/types"

import { api, errorText } from "@/lib/api"
import { useApp } from "@/store/app"

import { Field } from "../ui"

const SHAPES: Record<CanvasPreset, string> = {
  landscape: "w-12 h-[27px]",
  portrait: "w-[27px] h-12",
  square: "w-9 h-9",
}

export function NewProjectDialog() {
  const open = useApp((state) => state.dialog === "new-project")
  const openDialog = useApp((state) => state.openDialog)
  const projectsDir = useApp((state) => state.settings.projectsDir)
  const [name, setName] = useState("")
  const [preset, setPreset] = useState<CanvasPreset>("landscape")
  const [parentDir, setParentDir] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setName("")
      setPreset("landscape")
      setParentDir(null)
      setError(null)
      setBusy(false)
    }
  }, [open])

  const location = parentDir ?? projectsDir
  const trimmed = name.trim()

  async function create(): Promise<void> {
    if (!trimmed || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.invoke("project:create", { name: trimmed, preset, parentDir: parentDir ?? undefined })
      openDialog(null)
    } catch (caught) {
      setError(errorText(caught))
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && openDialog(null)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-[460px]" data-testid="new-project-dialog">
        <form
          className="grid grid-cols-[minmax(0,1fr)] gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>A project is a folder. Chop creates it and keeps everything inside.</DialogDescription>
          </DialogHeader>

          <Field label="Name">
            <Input
              autoFocus
              value={name}
              maxLength={80}
              placeholder="Launch teaser"
              data-testid="project-name"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Shape</span>
            <div role="radiogroup" aria-label="Shape" className="grid grid-cols-3 gap-2">
              {(Object.keys(CANVAS_PRESETS) as CanvasPreset[]).map((key) => {
                const item = CANVAS_PRESETS[key]
                const selected = key === preset
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPreset(key)}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-2xl px-2 pt-3 pb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_6%)]"
                    )}
                  >
                    <span className="flex h-12 items-center justify-center">
                      <span
                        className={cn(
                          "rounded-[5px]",
                          SHAPES[key],
                          selected ? "bg-primary-foreground" : "bg-foreground/25"
                        )}
                      />
                    </span>
                    <span className="text-sm leading-tight">
                      <span className="block font-medium">{item.label}</span>
                      <span className={cn("block text-xs tabular", selected ? "text-primary-foreground/70" : "text-muted-foreground")}>
                        {item.width} × {item.height}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex items-center gap-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-medium">Location</div>
              <div className="truncate text-muted-foreground" title={location}>
                {location.replace(/^\/Users\/[^/]+/, "~")}
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                const chosen = await api.invoke("app:choose-folder", "Choose where to keep this project").catch(() => null)
                if (chosen) setParentDir(chosen)
              }}
            >
              Change
            </Button>
          </div>

          {error && (
            <p role="alert" className="selectable rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => openDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!trimmed || busy} data-testid="create-project">
              {busy ? "Creating" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
