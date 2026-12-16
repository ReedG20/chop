import { createContext, memo, useContext } from "react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { PlayIcon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { ThreadItem } from "@shared/types"

import { api } from "@/lib/api"
import { watchFromStart } from "@/lib/commands"
import { duration } from "@/lib/time"
import { useApp } from "@/store/app"

import { Dash, Ruled } from "../ink"
import { Icon } from "../ui"
import { AttachmentChip } from "./Attachments"

const PLUGINS = [remarkGfm]

/** Whether the list being drawn is a numbered one; its items count for themselves. */
const Numbered = createContext(false)

interface Drawn {
  children?: React.ReactNode
  className?: string
  node?: { position?: { start: { line: number } } }
}

const COMPONENTS = {
  ul({ children, className }: Drawn) {
    return (
      <Numbered.Provider value={false}>
        <ul className={className}>{children}</ul>
      </Numbered.Provider>
    )
  },
  ol({ children, className }: Drawn) {
    return (
      <Numbered.Provider value={true}>
        <ol className={className}>{children}</ol>
      </Numbered.Provider>
    )
  },
  li: Item,
  hr() {
    return <Ruled className="prose-rule" />
  },
  a({ href, children }: { href?: string; children?: React.ReactNode }) {
    return (
      <a
        role="link"
        tabIndex={0}
        title={href}
        onClick={(event) => {
          event.preventDefault()
          if (href) void api.invoke("app:open-external", href)
        }}
      >
        {children}
      </a>
    )
  },
}

/** One thing in a list. In a plain list it gets a dash put in by hand in place of a bullet. */
function Item({ children, className, node }: Drawn) {
  const numbered = useContext(Numbered)
  // A box to tick is its own mark.
  const dashed = !numbered && !className?.includes("task-list-item")
  return (
    <li className={className} data-dashed={dashed || undefined}>
      {dashed && <Dash seed={node?.position?.start.line ?? 0} className="prose-dash" />}
      {children}
    </li>
  )
}

const AssistantText = memo(function AssistantText({ text }: { text: string }) {
  return (
    <div className="prose-chat selectable">
      <Markdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
})

/**
 * Something the person said. A queued one is waiting for the turn in progress
 * to end; it sits below that turn's work, quieter, until its own turn starts.
 */
export function UserMessage({ item, queued = false }: { item: Extract<ThreadItem, { kind: "user" }>; queued?: boolean }) {
  return (
    <div
      className={cn("flex flex-col items-end gap-1 pt-3 pb-1.5", queued && "opacity-55")}
      data-testid={queued ? "message-queued" : "message-user"}
    >
      {item.attachments && item.attachments.length > 0 && (
        <div className="flex max-w-[88%] flex-wrap justify-end gap-1.5 pb-0.5">
          {item.attachments.map((file) => (
            <AttachmentChip key={file.path} file={file} />
          ))}
        </div>
      )}
      {item.text && (
        <div className="selectable max-w-[88%] rounded-[20px] rounded-br-lg bg-muted px-4 py-2.5 text-base leading-normal whitespace-pre-wrap [overflow-wrap:anywhere]">
          {item.text}
        </div>
      )}
      {queued ? (
        <div className="pr-1.5 text-xs text-muted-foreground">Sends when Chop is done</div>
      ) : (
        item.context && <div className="pr-1.5 text-xs text-muted-foreground">{item.context}</div>
      )}
    </div>
  )
}

/** After Chop's latest turn: one press to see what it made, wherever the preview has got to. */
function WatchButton() {
  const watchable = useApp((state) => (state.project?.composition.clips.length ?? 0) > 0)
  if (!watchable) return null
  return (
    <button
      data-testid="watch"
      onClick={watchFromStart}
      className="flex h-6 items-center gap-1 rounded-full bg-muted pr-2.5 pl-2 font-medium text-foreground outline-none hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_8%)] focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <Icon icon={PlayIcon} size={12} />
      Watch from the start
    </button>
  )
}

export const ThreadItemView = memo(function ThreadItemView({
  item,
  latest = false,
}: {
  item: ThreadItem
  /** The last thing in the thread. */
  latest?: boolean
}) {
  switch (item.kind) {
    case "user":
      return <UserMessage item={item} />
    case "assistant":
      return item.text.trim() ? (
        <div className="py-1.5" data-testid="message-assistant">
          <AssistantText text={item.text} />
        </div>
      ) : null
    case "thinking":
    case "tool":
      // Work is shown a block at a time, by `ActivityBlock`.
      return null
    case "notice":
      return (
        <div
          role={item.level === "error" ? "alert" : undefined}
          data-testid="notice"
          className={cn(
            "my-1 flex flex-col items-start gap-2 rounded-2xl px-4 py-3 text-sm leading-relaxed",
            item.level === "error" ? "bg-destructive/10" : "bg-muted text-muted-foreground"
          )}
        >
          <span className="selectable">{item.text}</span>
          {item.action === "settings" && (
            <Button size="xs" variant="secondary" onClick={() => useApp.getState().openDialog("settings")}>
              Open Settings
            </Button>
          )}
        </div>
      )
    case "turn":
      return (
        <div className="tabular flex items-center gap-2.5 pb-3 text-xs text-muted-foreground" data-testid="turn-end">
          {item.stopped ? `Stopped after ${duration(item.seconds)}` : `Worked for ${duration(item.seconds)}`}
          {latest && <WatchButton />}
        </div>
      )
  }
})
