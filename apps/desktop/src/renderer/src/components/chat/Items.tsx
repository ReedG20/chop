import { memo, useState } from "react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { ArrowRight01Icon, PlayIcon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { ThreadItem } from "@shared/types"

import { api } from "@/lib/api"
import { watchFromStart } from "@/lib/commands"
import { duration } from "@/lib/time"
import { useApp } from "@/store/app"

import { Icon } from "../ui"
import { AttachmentChip } from "./Attachments"
import { exitCode, summarizeTool } from "./tools"

const PLUGINS = [remarkGfm]

const COMPONENTS = {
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

const AssistantText = memo(function AssistantText({ text }: { text: string }) {
  return (
    <div className="prose-chat selectable">
      <Markdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
})

function Disclosure({
  summary,
  children,
  defaultOpen = false,
  canOpen = true,
}: {
  summary: React.ReactNode
  children: React.ReactNode
  defaultOpen?: boolean
  canOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div>
      <button
        disabled={!canOpen}
        aria-expanded={canOpen ? open : undefined}
        onClick={() => setOpen((value) => !value)}
        className="group flex max-w-full items-center gap-1 rounded-md text-left text-sm text-muted-foreground outline-none enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <span className="flex min-w-0 items-baseline gap-2">{summary}</span>
        {canOpen && (
          <Icon
            icon={ArrowRight01Icon}
            size={14}
            className={cn("shrink-0 opacity-0 transition-transform group-hover:opacity-100", open && "rotate-90 opacity-100")}
          />
        )}
      </button>
      {open && canOpen && children}
    </div>
  )
}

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

function ToolRow({ item }: { item: Extract<ThreadItem, { kind: "tool" }> }) {
  const projectPath = useApp((state) => state.project?.path ?? "")
  const summary = summarizeTool(item.name, item.input, projectPath)
  const running = item.status === "running"
  const code = item.status === "error" ? exitCode(item.name, item.result) : null
  const failed = (item.status === "error" && code === null) || item.status === "denied"
  const body = [summary.detail, item.result].filter(Boolean).join("\n\n")
  return (
    <Disclosure
      canOpen={body.length > 0}
      summary={
        <>
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 self-center rounded-[2px]",
              running ? "seal-working bg-seal" : failed ? "bg-seal" : "bg-muted-foreground/45"
            )}
          />
          <span className="shrink-0">
            {item.status === "denied" ? "Not allowed:" : running ? summary.doing : summary.done}
          </span>
          {summary.target && (
            <span className={cn("truncate text-foreground/80", summary.code && "font-mono text-xs")}>
              {summary.target}
            </span>
          )}
          {failed && item.status === "error" && <span className="shrink-0 text-seal">didn't work</span>}
          {code !== null && <span className="shrink-0 text-muted-foreground">exit code {code}</span>}
        </>
      }
    >
      <pre className="selectable mt-2 mb-1 max-h-56 overflow-auto rounded-xl bg-muted p-3 font-mono text-2xs leading-relaxed whitespace-pre-wrap">
        {body}
      </pre>
    </Disclosure>
  )
}

function Thinking({ item }: { item: Extract<ThreadItem, { kind: "thinking" }> }) {
  const hasText = item.text.trim().length > 0
  return (
    <Disclosure
      canOpen={hasText}
      summary={
        <>
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 self-center rounded-[2px]",
              item.streaming ? "seal-working bg-seal" : "bg-muted-foreground/45"
            )}
          />
          <span>{item.streaming ? "Thinking" : "Thought it through"}</span>
        </>
      }
    >
      <div className="selectable mt-2 mb-1 rounded-xl bg-muted p-3 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
        {item.text.trim()}
      </div>
    </Disclosure>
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
      return <Thinking item={item} />
    case "tool":
      return <ToolRow item={item} />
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
