import { useEffect } from "react"

import { TooltipProvider } from "@workspace/ui/components/tooltip"

import { ExportDialog } from "@/components/dialogs/Export"
import { NewProjectDialog } from "@/components/dialogs/NewProject"
import { SettingsDialog } from "@/components/dialogs/Settings"
import { Editor } from "@/components/Editor"
import { Launcher } from "@/components/Launcher"
import { Toaster } from "@/components/ui"
import { boot } from "@/lib/boot"
import { useApp } from "@/store/app"

/**
 * A tooltip is there for the icon someone is unsure of, not as a greeting for
 * every button the pointer crosses. It waits until the pointer has plainly stopped.
 */
const TOOLTIP_DELAY = 900

export function App() {
  const ready = useApp((state) => state.ready)
  const fatal = useApp((state) => state.fatal)
  const projectPath = useApp((state) => state.project?.path ?? null)

  useEffect(() => {
    void boot()
  }, [])

  // Paper is a property of the fills themselves, so the styles need to know of it at the root (`styles/paper.css`).
  const paper = useApp((state) => state.settings.paper)
  useEffect(() => {
    document.documentElement.toggleAttribute("data-paper", paper)
  }, [paper])

  if (fatal) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center">
        <div className="drag fixed inset-x-0 top-0 h-11" />
        <p className="text-lg font-medium">Chop couldn't start</p>
        <p className="selectable max-w-md text-muted-foreground">{fatal}</p>
      </div>
    )
  }
  if (!ready) return <div className="drag h-full bg-background" />

  return (
    <TooltipProvider delay={TOOLTIP_DELAY}>
      {projectPath ? <Editor key={projectPath} /> : <Launcher />}
      <NewProjectDialog />
      <SettingsDialog />
      <ExportDialog />
      <Toaster />
    </TooltipProvider>
  )
}
