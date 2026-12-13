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

import type { RenderQuality } from "@shared/types"

import { api } from "@/lib/api"
import { duration } from "@/lib/time"
import { attempt, useApp } from "@/store/app"
import { useEditor } from "@/store/editor"

import { Segmented } from "../Segmented"

const QUALITIES: { value: RenderQuality; label: string; hint: string }[] = [
  { value: "draft", label: "Draft", hint: "Fastest. Good for checking timing." },
  { value: "standard", label: "Standard", hint: "A good balance for sharing." },
  { value: "high", label: "High", hint: "Best picture, biggest file, slowest." },
]

function fileName(path: string): string {
  return path.split("/").pop() ?? path
}

export function ExportDialog() {
  const open = useApp((state) => state.dialog === "export")
  const openDialog = useApp((state) => state.openDialog)
  const render = useApp((state) => state.render)
  const project = useApp((state) => state.project)
  const ffmpeg = useApp((state) => state.toolchain.ffmpeg.found)
  const [quality, setQuality] = useState<RenderQuality>("standard")
  const [fps, setFps] = useState("30")
  const [showLog, setShowLog] = useState(false)

  const root = project?.composition.root ?? null
  const length = project?.composition.duration ?? 0

  useEffect(() => {
    if (open) {
      setShowLog(false)
      setFps(String([24, 30, 60].includes(root?.fps ?? 30) ? (root?.fps ?? 30) : 30))
      // A finished or failed export from last time has been seen; start clean.
      if (render.status !== "running") useApp.setState({ render: { status: "idle" } })
    }
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function start(): Promise<void> {
    const outputPath = await attempt(api.invoke("render:choose-output"))
    if (!outputPath) return
    useEditor.getState().pause()
    await attempt(api.invoke("render:start", { quality, fps: Number(fps), outputPath }), "Couldn't start the export.")
  }

  const running = render.status === "running"
  const empty = !root || length <= 0

  return (
    <Dialog open={open} onOpenChange={(next) => !next && openDialog(null)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-[460px]" data-testid="export-dialog">
        <DialogHeader>
          <DialogTitle>Export video</DialogTitle>
          <DialogDescription>
            {root
              ? `${root.width} × ${root.height}, ${duration(length)}, as an MP4.`
              : "This project has no composition to export yet."}
          </DialogDescription>
        </DialogHeader>

        {render.status === "running" && (
          <div className="flex flex-col gap-2" data-testid="export-progress">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground transition-[width] duration-300"
                style={{ width: `${Math.max(2, render.percent)}%` }}
              />
            </div>
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>{render.stage}</span>
              <span className="tabular">{Math.round(render.percent)}%</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Saving to {fileName(render.outputPath)}. You can close this and keep working.
            </p>
          </div>
        )}

        {render.status === "done" && (
          <div className="rounded-2xl bg-muted px-4 py-3 text-sm" data-testid="export-done">
            <div className="font-medium">Exported {fileName(render.outputPath)}</div>
            <div className="text-muted-foreground">Took {duration(render.seconds)}.</div>
          </div>
        )}

        {render.status === "failed" && (
          <div className="flex flex-col gap-2 rounded-2xl bg-destructive/10 px-4 py-3 text-sm" role="alert">
            <div className="font-medium text-destructive">The export didn't finish</div>
            <div className="selectable">{render.message}</div>
            {render.log && (
              <>
                <button
                  className="self-start text-xs underline underline-offset-2"
                  onClick={() => setShowLog((value) => !value)}
                >
                  {showLog ? "Hide details" : "Show details"}
                </button>
                {showLog && (
                  <pre className="selectable max-h-40 overflow-auto rounded-lg bg-background/60 p-2 font-mono text-2xs leading-relaxed whitespace-pre-wrap">
                    {render.log}
                  </pre>
                )}
              </>
            )}
          </div>
        )}

        {render.status === "cancelled" && (
          <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">Export cancelled.</p>
        )}

        {!running && render.status !== "done" && (
          <div className="flex flex-col gap-4">
            {!ffmpeg && (
              <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm">
                Exporting needs FFmpeg. Install it with{" "}
                <code className="rounded bg-background/60 px-1 font-mono text-xs">brew install ffmpeg</code>, then
                open Settings and check again.
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Quality</span>
              <Segmented<RenderQuality>
                label="Quality"
                value={quality}
                onChange={setQuality}
                options={QUALITIES.map(({ value, label }) => ({ value, label }))}
              />
              <span className="text-xs text-muted-foreground">
                {QUALITIES.find((item) => item.value === quality)?.hint}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Frames per second</span>
              <Segmented
                label="Frames per second"
                value={fps}
                onChange={setFps}
                options={[
                  { value: "24", label: "24" },
                  { value: "30", label: "30" },
                  { value: "60", label: "60" },
                ]}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          {running ? (
            <>
              <Button variant="ghost" onClick={() => openDialog(null)}>
                Keep working
              </Button>
              <Button variant="secondary" onClick={() => void attempt(api.invoke("render:cancel"))}>
                Cancel export
              </Button>
            </>
          ) : render.status === "done" ? (
            <>
              <Button variant="ghost" onClick={() => openDialog(null)}>
                Done
              </Button>
              <Button onClick={() => void api.invoke("app:reveal", render.outputPath)}>Show in Finder</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => openDialog(null)}>
                Cancel
              </Button>
              <Button disabled={empty || !ffmpeg} data-testid="export-start" onClick={() => void start()}>
                {render.status === "failed" ? "Try again" : "Choose where to save"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
