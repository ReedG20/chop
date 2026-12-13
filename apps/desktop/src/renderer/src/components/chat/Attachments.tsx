import { Cancel01Icon, File01Icon, Image01Icon, MusicNote01Icon, Video01Icon } from "@hugeicons/core-free-icons"

import { cn } from "@workspace/ui/lib/utils"

import type { Attachment } from "@shared/types"

import { api } from "@/lib/api"
import { useApp } from "@/store/app"

import { Icon } from "../ui"

const KINDS: [RegExp, typeof File01Icon][] = [
  [/\.(png|jpe?g|gif|webp|heic|avif|svg|bmp|tiff?)$/i, Image01Icon],
  [/\.(mp4|mov|m4v|webm|mkv|avi)$/i, Video01Icon],
  [/\.(mp3|wav|m4a|aac|flac|ogg|aiff?)$/i, MusicNote01Icon],
]

function iconFor(name: string): typeof File01Icon {
  return KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? File01Icon
}

/**
 * A file that goes, or went, with one message. Pressing it shows Chop's copy
 * in Finder; in the message box it can also be taken off again.
 */
export function AttachmentChip({
  file,
  onRemove,
  className,
}: {
  file: Attachment
  onRemove?: () => void
  className?: string
}) {
  const project = useApp((state) => state.project?.path ?? "")
  return (
    <span
      data-testid="attachment"
      className={cn("flex h-8 max-w-[220px] items-center rounded-[10px] bg-foreground/[0.07] text-sm", className)}
    >
      <button
        type="button"
        aria-label={`Show ${file.name} in Finder`}
        onClick={() => void api.invoke("app:reveal", `${project}/${file.path}`).catch(() => {})}
        className={cn(
          "flex h-full min-w-0 items-center gap-1.5 rounded-[10px] pl-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
          onRemove ? "pr-1" : "pr-2.5"
        )}
      >
        <Icon icon={iconFor(file.name)} size={15} className="text-muted-foreground" />
        <span className="truncate">{file.name}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${file.name}`}
          data-testid="remove-attachment"
          onClick={onRemove}
          className="mr-1 flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Icon icon={Cancel01Icon} size={12} />
        </button>
      )}
    </span>
  )
}
