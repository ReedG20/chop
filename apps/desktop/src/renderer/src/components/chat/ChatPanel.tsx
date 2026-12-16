import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ArrowDown02Icon, BubbleChatAddIcon, Clock01Icon } from "@hugeicons/core-free-icons"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import { artAnchor } from "@/lib/art"
import { relativeTime } from "@/lib/time"
import { useLinger } from "@/lib/useLinger"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"

import { ToolchainStatus } from "../ToolchainStatus"
import { Icon, IconButton, Seal } from "../ui"
import { Composer } from "./Composer"
import { ThreadItemView, UserMessage } from "./Items"
import { Koi } from "./Koi"
import { Requests } from "./Requests"

function History() {
  const threads = useChat((state) => state.threads)
  const currentId = useChat((state) => state.thread?.id)
  const open = useChat((state) => state.open)
  const remove = useChat((state) => state.remove)
  const others = threads.filter((thread) => thread.id !== currentId)
  const current = threads.find((thread) => thread.id === currentId)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Earlier chats"
        title="Earlier chats"
        data-testid="chat-history"
        className="no-drag flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-muted aria-expanded:text-foreground"
      >
        <Icon icon={Clock01Icon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60vh] w-72">
        {others.length === 0 && (
          <div className="px-2.5 py-2 text-sm text-muted-foreground">No earlier chats in this project.</div>
        )}
        {others.map((thread) => (
          <DropdownMenuItem key={thread.id} onClick={() => void open(thread.id)} className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate">{thread.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {thread.running ? "Working" : relativeTime(thread.updatedAt)}
            </span>
          </DropdownMenuItem>
        ))}
        {current && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={current.running} onClick={() => void remove(current.id)}>
              Delete this chat
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ideasFor(hasMedia: boolean, hasClips: boolean): string[] {
  if (hasClips) {
    return [
      "Watch what's on the timeline and tighten the pacing",
      "Add an animated title over the first three seconds",
      "Give the whole piece a consistent look: type, colour and transitions",
    ]
  }
  if (hasMedia) {
    return [
      "Cut my media into a fast 15-second montage with a title at the start",
      "Lay my clips out in order and add simple crossfades between them",
      "Make a 6-second intro card, then play my first video",
    ]
  }
  return [
    "Make a 10-second animated title card for a film called Night Market",
    "Build a 15-second product teaser with three short lines of text",
    "Animate a countdown from 5 with a bold number filling the frame",
  ]
}

/** What a chat with nothing in it opens on. It sits directly above the message box. */
function Greeting() {
  // A project with something in it is past "what are we making".
  const hasClips = useApp((state) => (state.project?.composition.clips.length ?? 0) > 0)
  return (
    <div ref={artAnchor("greeting")} className="flex flex-1 flex-col justify-end pb-4 pl-1.5" data-testid="greeting">
      <Seal size={38} />
      <h2 className="mt-5 text-2xl font-semibold tracking-[-0.02em] @max-[520px]/chat:mt-4 @max-[520px]/chat:text-xl">
        {hasClips ? "What should change?" : "What are we making?"}
      </h2>
      <p className="mt-2 max-w-[48ch] text-base leading-snug text-muted-foreground">
        {hasClips
          ? "Say it the way you'd say it to an editor. Chop can see the video and where you've paused it, and anything it changes can be undone."
          : "Describe it and Chop makes it. Drop in footage to work from, and open the editor whenever you'd rather change something by hand."}
      </p>
    </div>
  )
}

/** Places to start from, under the message box of an empty chat. They follow what the project has in it. */
function Ideas({ shown }: { shown: boolean }) {
  const hasMedia = useApp((state) => (state.project?.media.length ?? 0) > 0)
  const hasClips = useApp((state) => (state.project?.composition.clips.length ?? 0) > 0)
  return (
    <div
      ref={artAnchor("ideas")}
      className={cn(
        "mx-auto grid w-full max-w-[720px] gap-1.5 pt-1 transition-opacity duration-200 @min-[600px]/chat:grid-cols-3",
        !shown && "opacity-0"
      )}
    >
      {ideasFor(hasMedia, hasClips).map((idea) => (
        <button
          key={idea}
          tabIndex={shown ? 0 : -1}
          onClick={() => {
            useChat.getState().setDraft(idea)
            useChat.getState().focus()
          }}
          className="rounded-2xl bg-muted px-4 py-3 text-left text-sm leading-snug outline-none hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_6%)] focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {idea}
        </button>
      ))}
    </div>
  )
}

function Working({ status, activity }: { status: string; activity: string | null }) {
  const text = status === "stopping" ? "Stopping" : (activity ?? (status === "starting" ? "Starting" : "Working"))
  return (
    <div className="flex items-center gap-2 py-1.5 text-sm text-muted-foreground" data-testid="working" role="status">
      <span className="seal-working size-1.5 shrink-0 rounded-[2px] bg-seal" aria-hidden />
      {text}
    </div>
  )
}

/** How the message box travels between the middle of an empty chat and the foot of a busy one. */
const SETTLE = "420ms cubic-bezier(0.32, 0.72, 0, 1)"

/**
 * The conversation. It fills whatever panel it is given: the whole window
 * when a project has just begun, a column beside the editor later. The thread
 * and the message box keep to a comfortable reading width either way.
 */
export function ChatPanel() {
  const thread = useChat((state) => state.thread)
  const loading = useChat((state) => state.loading)
  const newThread = useChat((state) => state.newThread)
  const claude = useApp((state) => state.toolchain.claude.state)
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [away, setAway] = useState(false)
  // Nothing moves on the way in: the first thing seen is already where it belongs.
  const [settled, setSettled] = useState(false)

  const items = thread?.items ?? []
  const busy = thread ? thread.status !== "idle" : false
  const koi = useApp((state) => state.settings.koi)
  const blocked = claude === "missing" || claude === "signed-out" || claude === "error"
  // An empty chat holds the message box in the middle, with places to start under it.
  const empty = !loading && items.length === 0 && !busy
  const ideas = useLinger(empty, 420)

  // Follow new output unless the user has scrolled up to read something.
  useLayoutEffect(() => {
    const node = list.current
    if (node && stick.current) node.scrollTop = node.scrollHeight
  }, [thread])

  useEffect(() => {
    stick.current = true
    setAway(false)
  }, [thread?.id])

  useEffect(() => {
    if (loading) return
    const frame = requestAnimationFrame(() => setSettled(true))
    return () => cancelAnimationFrame(frame)
  }, [loading])

  return (
    <div className="@container/chat flex h-full min-h-0 flex-col" data-testid="chat" data-empty={empty || undefined}>
      <div className="shrink-0 pr-2 pl-4">
        <div className="mx-auto flex h-12 w-full max-w-[720px] items-center gap-0.5">
          <div className="min-w-0 flex-1 truncate text-sm font-medium" data-testid="chat-title">
            {thread?.title ?? "Chat"}
          </div>
          <History />
          <IconButton
            icon={BubbleChatAddIcon}
            label="New chat"
            shortcut="⇧⌘O"
            data-testid="new-chat"
            onClick={() => void newThread()}
          />
        </div>
      </div>

      <div
        className={cn(
          "relative isolate flex min-h-0 flex-1 flex-col transition-opacity duration-200",
          loading && "opacity-0"
        )}
      >
        {/* Behind everything here, and it takes no clicks. It stays after the first message, to be seen to leave. */}
        {koi && (
          <div className="art-layer" aria-hidden>
            <Koi empty={empty} />
          </div>
        )}
        {/* In a short window the greeting keeps its room and the ideas under the box give way. */}
        <div className={cn("relative flex min-h-0 flex-1 basis-0 flex-col", empty && "min-h-[min(224px,46%)]")}>
          <div
            ref={list}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-2 pb-3"
            onScroll={(event) => {
              const node = event.currentTarget
              const atBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 48
              stick.current = atBottom
              setAway(!atBottom)
            }}
          >
            <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col">
              {empty ? (
                <Greeting />
              ) : (
                <div className="flex flex-col gap-1.5">
                  {items.map((item, index) => (
                    <ThreadItemView key={item.id} item={item} latest={index === items.length - 1} />
                  ))}
                  {thread && busy && thread.requests.length === 0 && (
                    <Working status={thread.status} activity={thread.activity} />
                  )}
                  {thread?.queued.map((item) => (
                    <UserMessage key={item.id} item={item} queued />
                  ))}
                </div>
              )}
            </div>
          </div>
          {away && (
            <button
              aria-label="Jump to the latest message"
              onClick={() => {
                const node = list.current
                if (node) node.scrollTo({ top: node.scrollHeight, behavior: "smooth" })
              }}
              className={cn(
                "absolute bottom-2 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full bg-foreground text-background shadow-lg outline-none hover:bg-foreground/85 focus-visible:ring-3 focus-visible:ring-ring/40"
              )}
            >
              <Icon icon={ArrowDown02Icon} size={16} strokeWidth={2.2} />
            </button>
          )}
        </div>

        <div className="shrink-0 px-2.5 pt-1 pb-2.5">
          <div className="mx-auto flex w-full max-w-[720px] flex-col gap-2">
            {thread && <Requests requests={thread.requests} />}
            {blocked && (
              <div className="rounded-3xl bg-muted p-4">
                <ToolchainStatus />
              </div>
            )}
            <Composer disabled={!thread || blocked} />
          </div>
        </div>

        {/* The room under the message box. Its share of the height is what lifts the box to the middle. */}
        <div
          className={cn("min-h-0 basis-0 px-2.5", empty ? "overflow-y-auto" : "overflow-hidden")}
          style={{ flexGrow: empty ? 1.3 : 0, transition: settled ? `flex-grow ${SETTLE}` : undefined }}
        >
          {ideas && <Ideas shown={empty} />}
        </div>
      </div>
    </div>
  )
}
