import { useState } from "react"
import { Cancel01Icon, Settings01Icon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { api } from "@/lib/api"
import { openProject } from "@/lib/commands"
import { relativeTime } from "@/lib/time"
import { useFileDrag } from "@/lib/useFileDrag"
import { attempt, useApp } from "@/store/app"

import { Garden } from "./Garden"
import { Corners, Doodle } from "./ink"
import { ToolchainStatus } from "./ToolchainStatus"
import { Icon, IconButton, Seal } from "./ui"
import { Wordmark } from "./Wordmark"

function shortPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+/, "~")
}

export function Launcher() {
  const recents = useApp((state) => state.recents)
  const openDialog = useApp((state) => state.openDialog)
  const version = useApp((state) => state.version)
  const dropping = useFileDrag()
  const [opening, setOpening] = useState<string | null>(null)
  // The pointer or the keyboard is on "New project": its plus is drawn live.
  const [inviting, setInviting] = useState(false)

  async function open(path?: string): Promise<void> {
    setOpening(path ?? "")
    await openProject(path)
    setOpening(null)
  }

  return (
    <div
      className="relative flex h-full bg-background p-(--panel-gap)"
      data-desk
      data-testid="launcher"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault()
      }}
      onDrop={(event) => {
        event.preventDefault()
        const file = event.dataTransfer.files[0]
        if (file) void open(api.pathForFile(file))
      }}
    >
      <div className="drag absolute inset-x-0 top-0 h-12" />

      {/* The mark and the two ways in sit on the desk; the list of projects is the panel. */}
      <div className="flex w-[380px] shrink-0 flex-col px-11 pt-[13vh] pb-9">
        <Seal size={76} className="-ml-1.5" />
        <Wordmark className="mt-7 h-[52px] w-auto self-start text-foreground" />
        <p className="mt-5 max-w-[24ch] text-lg leading-snug text-muted-foreground">
          Edit video by asking for it, then fine-tune every cut on the timeline.
        </p>
        <div className="mt-9 flex flex-col gap-2">
          <Button
            size="lg"
            className="h-11 justify-start gap-2.5 px-4 text-base"
            data-testid="new-project"
            onClick={() => openDialog("new-project")}
            onPointerEnter={() => setInviting(true)}
            onPointerLeave={() => setInviting(false)}
            onFocus={(event) => setInviting(event.currentTarget.matches(":focus-visible"))}
            onBlur={() => setInviting(false)}
          >
            <Doodle name="plus" size={18} pen="brush" weight={2} live={inviting} />
            New project
          </Button>
          <Button
            size="lg"
            variant="secondary"
            className="h-11 justify-start gap-2.5 bg-card px-4 text-base hover:bg-card/70"
            disabled={opening !== null}
            onClick={() => void open()}
          >
            <Doodle name="folder" size={18} pen="brush" weight={1.8} />
            Open a project folder
          </Button>
        </div>
        <div className="mt-auto pt-8">
          <ToolchainStatus />
          <p className="mt-4 text-xs text-muted-foreground">
            Chop {version} is free and open source. Your projects stay on this Mac.
          </p>
        </div>
      </div>

      <div
        className={cn(
          "panel relative flex min-w-0 flex-1 flex-col px-5 pt-[13vh] pb-5 transition-colors",
          dropping && "bg-muted"
        )}
      >
        {/* A folder held over the window: corners drawn round where it will be opened. */}
        {dropping && <Corners className="inset-3 z-20 text-foreground" />}
        <div className="absolute top-2 right-2">
          <IconButton icon={Settings01Icon} label="Settings" tooltip={false} onClick={() => openDialog("settings")} />
        </div>
        <div className="relative z-10 mx-auto flex min-h-0 w-full max-w-[620px] flex-1 flex-col">
          <h2 className="px-4 text-lg font-semibold">Recent projects</h2>
          {recents.length === 0 ? (
            <p className="mt-2 max-w-[46ch] px-4 text-base text-muted-foreground">
              Projects you create or open show up here. Each one is a plain folder: an HTML composition, your media and
              your chats with Chop.
            </p>
          ) : (
            <ul className="mt-3 -mr-3 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-3">
              {recents.map((recent) => (
                <li key={recent.path} className="group relative">
                  <button
                    data-testid="recent-project"
                    disabled={!recent.exists || opening !== null}
                    onClick={() => void open(recent.path)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left outline-none",
                      recent.exists ? "hover:bg-muted focus-visible:bg-muted" : "opacity-55"
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium">{recent.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {recent.exists ? shortPath(recent.path) : "This folder was moved or deleted"}
                      </span>
                    </span>
                    <span className="shrink-0 pr-8 text-xs text-muted-foreground tabular">
                      {relativeTime(recent.openedAt)}
                    </span>
                  </button>
                  <button
                    aria-label={`Remove ${recent.name} from recent projects`}
                    title="Remove from this list"
                    onClick={() => void attempt(api.invoke("project:forget", recent.path))}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100"
                  >
                    <Icon icon={Cancel01Icon} size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {/* Kept clear under the list for what grows in the corner. In a short window both go. */}
          <div className="h-36 shrink-0 [@media(max-height:680px)]:hidden" />
        </div>
        <Garden className="[@media(max-height:680px)]:hidden" />
      </div>
    </div>
  )
}
