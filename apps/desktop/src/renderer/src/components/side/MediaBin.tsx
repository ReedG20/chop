import { useState } from "react"
import { Add01Icon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { MediaAsset } from "@shared/types"

import { api } from "@/lib/api"
import { addClip, importMedia } from "@/lib/commands"
import { ASSET_MIME, setDraggedAsset } from "@/lib/media"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { describeMedia, MediaThumb } from "../MediaThumb"
import { Icon } from "../ui"

function MediaRow({ asset, baseUrl }: { asset: MediaAsset; baseUrl: string }) {
  // Placing a clip by hand is editing, and only offered where the timeline can be seen.
  const editing = useView((state) => state.editing)

  function addAtPlayhead(): void {
    if (editing && asset.readable) void addClip(asset.path, useEditor.getState().playhead)
  }

  /** Names the file in the message box, so the person can say what to do with it. */
  function mention(): void {
    useView.getState().setMediaOpen(false)
    useChat.getState().mention(asset.name)
  }

  return (
    <li className="min-w-0">
      <div
        role="button"
        tabIndex={0}
        draggable={editing && asset.readable}
        data-testid="media-item"
        data-generated={asset.generated || undefined}
        onDragStart={(event) => {
          setDraggedAsset(asset)
          event.dataTransfer.setData(ASSET_MIME, asset.path)
          event.dataTransfer.effectAllowed = "copy"
        }}
        onDragEnd={() => setDraggedAsset(null)}
        onDoubleClick={addAtPlayhead}
        onKeyDown={(event) => {
          if (event.key === "Enter") addAtPlayhead()
        }}
        className={cn(
          "group flex items-center gap-3 rounded-[14px] p-1.5 outline-none hover:bg-muted focus-visible:bg-muted",
          !asset.readable && "opacity-60"
        )}
      >
        <MediaThumb asset={asset} baseUrl={baseUrl} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{asset.name}</div>
          <div className="truncate text-xs text-muted-foreground tabular">{describeMedia(asset)}</div>
        </div>
        {editing && asset.readable && (
          <button
            aria-label={`Add ${asset.name} at the playhead`}
            title="Add at the playhead"
            onClick={(event) => {
              event.stopPropagation()
              addAtPlayhead()
            }}
            className="mr-0.5 rounded-full p-1.5 text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100"
          >
            <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
          </button>
        )}
        {!editing && (
          <button
            data-testid="mention-media"
            aria-label={`Mention ${asset.name} in your message`}
            onClick={(event) => {
              event.stopPropagation()
              mention()
            }}
            className="mr-0.5 h-7 shrink-0 rounded-full bg-foreground/[0.07] px-2.5 text-xs font-medium text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:bg-foreground/[0.12] hover:text-foreground focus-visible:opacity-100"
          >
            Mention
          </button>
        )}
      </div>
    </li>
  )
}

/**
 * The project's media. In a side panel or a popover it is a column that
 * scrolls, with Import media held at its foot. `spread` is for a wide place
 * with room of its own (under the message box of a new project): the files
 * sit side by side and whatever holds it does the scrolling.
 */
export function MediaBin({ spread = false }: { spread?: boolean }) {
  const media = useApp((state) => state.project?.media ?? [])
  const baseUrl = useApp((state) => state.project?.baseUrl ?? "")
  const [dropping, setDropping] = useState(false)

  // What the person brought in, and apart from it, what was made along the way.
  const theirs = media.filter((asset) => !asset.generated)
  const made = media.filter((asset) => asset.generated)
  // Side by side where there is the width for it.
  const columns = spread ? "grid gap-x-2 @min-[520px]/media:grid-cols-2" : undefined

  return (
    <div
      className={cn(
        "flex flex-col transition-colors",
        spread ? "@container/media rounded-3xl" : "min-h-0 flex-1",
        dropping && "bg-muted"
      )}
      data-testid="media-bin"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = "copy"
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
      }}
      onDrop={(event) => {
        setDropping(false)
        if (event.dataTransfer.files.length === 0) return
        event.preventDefault()
        event.stopPropagation()
        const paths = [...event.dataTransfer.files].map((file) => api.pathForFile(file)).filter(Boolean)
        void importMedia(paths)
      }}
    >
      {media.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center gap-3 px-6 text-center",
            spread ? "py-6" : "flex-1 py-8"
          )}
        >
          <p className={cn("text-sm text-muted-foreground", spread ? "max-w-[44ch]" : "max-w-[26ch]")}>
            Drop video, audio or images here. Chop copies them into the project's assets folder.
          </p>
          <Button variant="secondary" size="lg" data-testid="import-media" onClick={() => void importMedia()}>
            <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
            Import media
          </Button>
        </div>
      ) : (
        <>
          <div className={cn("px-2 pb-2", spread ? "pt-2" : "min-h-0 flex-1 overflow-y-auto")}>
            <ul className={columns}>
              {theirs.map((asset) => (
                <MediaRow key={asset.path} asset={asset} baseUrl={baseUrl} />
              ))}
            </ul>
            {made.length > 0 && (
              <section data-testid="media-generated">
                <h3
                  className={cn(
                    "px-1.5 pb-1 text-xs font-medium text-muted-foreground",
                    theirs.length > 0 ? "pt-4" : "pt-1",
                    spread && "text-center"
                  )}
                  title="Files Chop made for this edit, kept apart from yours in the project's generated folder"
                >
                  Made by Chop
                </h3>
                <ul className={columns}>
                  {made.map((asset) => (
                    <MediaRow key={asset.path} asset={asset} baseUrl={baseUrl} />
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className={cn("shrink-0 p-2", spread && "flex justify-center pt-1")}>
            <Button
              variant="secondary"
              size="lg"
              className={cn(!spread && "w-full")}
              data-testid="import-media"
              onClick={() => void importMedia()}
            >
              <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
              Import media
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
