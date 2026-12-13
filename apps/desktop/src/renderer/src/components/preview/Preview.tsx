import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { STAGE_PAD } from "@/lib/layout"
import { playback } from "@/lib/playback"
import { postControl, transport } from "@/lib/transport"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { useEditor } from "@/store/editor"
import { useView } from "@/store/view"

import { TrimFrame } from "./TrimFrame"

interface Frame {
  id: number
  url: string
}

interface RuntimeMessage {
  source?: string
  type?: string
  currentTime?: number
  /** With `parent-copies`: the clips the frame would play aloud. */
  media?: unknown
}

/** How long a freshly loaded frame may take to show the right moment before it is shown anyway. */
const SETTLE_MS = 1500

/**
 * The composition, live. Every change to the file loads a new frame behind
 * the one on screen and swaps them once the new one has caught up to the
 * playhead, so an edit never flashes the stage blank.
 *
 * The frames only draw. Time and sound belong to `playback`, which each frame
 * follows once it is the one on screen.
 */
function Stage({ compact }: { compact: boolean }) {
  const baseUrl = useApp((state) => state.project?.baseUrl ?? "")
  const revision = useApp((state) => state.project?.revision ?? 0)
  const root = useApp((state) => state.project?.composition.root ?? null)
  const [frames, setFrames] = useState<Frame[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [loaded, setLoaded] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const elements = useRef(new Map<number, HTMLIFrameElement>())
  const activeRef = useRef<number | null>(null)
  const settleTimers = useRef(new Map<number, number>())

  // One frame per revision; anything between the one showing and the newest is dropped.
  useEffect(() => {
    if (!baseUrl) return
    const next: Frame = { id: revision, url: `${baseUrl}index.html?chop-preview=${revision}` }
    setFrames((current) => {
      if (current.some((frame) => frame.id === next.id)) return current
      const active = current.find((frame) => frame.id === activeRef.current)
      return active ? [active, next] : [next]
    })
  }, [baseUrl, revision])

  useLayoutEffect(() => {
    const node = container.current
    if (!node) return
    const observer = new ResizeObserver(() => setSize({ width: node.clientWidth, height: node.clientHeight }))
    observer.observe(node)
    setSize({ width: node.clientWidth, height: node.clientHeight })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    function promote(id: number): void {
      if (activeRef.current === id) return
      const frame = elements.current.get(id)?.contentWindow
      if (!frame) return
      window.clearTimeout(settleTimers.current.get(id))
      settleTimers.current.delete(id)
      activeRef.current = id
      transport.attach(frame)
      const editor = useEditor.getState()
      transport.setMuted(editor.muted)
      transport.seek(editor.playhead, "commit")
      // Picks playing back up on the new frame, if it was.
      playback.attach(frame)
      setActiveId(id)
      setLoaded(true)
      setFrames((current) => current.filter((item) => item.id >= id))
    }

    function onMessage(event: MessageEvent): void {
      const data = event.data as RuntimeMessage | null
      if (!data || data.source !== "hf-preview") return
      let id: number | null = null
      for (const [key, element] of elements.current) {
        if (element.contentWindow === event.source) id = key
      }
      if (id === null) return
      const editor = useEditor.getState()
      const isActive = id === activeRef.current
      // Older than what is showing: it lost the race and is about to be removed.
      if (!isActive && activeRef.current !== null && id < activeRef.current) return
      const frame = event.source as Window

      if (data.type === "parent-copies") {
        playback.setCopies(frame, data.media)
        return
      }
      if (data.type === "ready" || data.type === "timeline") playback.greet(frame)
      if (isActive) return

      if (data.type === "ready" || data.type === "timeline") {
        postControl(frame, "set-muted", { muted: true })
        postControl(frame, "seek", { timeSeconds: editor.playhead, seekMode: "commit" })
        if (!settleTimers.current.has(id)) {
          const pending = id
          settleTimers.current.set(id, window.setTimeout(() => promote(pending), SETTLE_MS))
        }
      } else if (data.type === "state" && typeof data.currentTime === "number") {
        if (Math.abs(data.currentTime - editor.playhead) < 0.08 || activeRef.current === null) promote(id)
        else postControl(frame, "seek", { timeSeconds: editor.playhead, seekMode: "commit" })
      }
    }

    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [])

  useEffect(() => {
    const timers = settleTimers.current
    return () => {
      transport.attach(null)
      playback.attach(null)
      for (const timer of timers.values()) window.clearTimeout(timer)
    }
  }, [])

  const width = root?.width ?? 1920
  const height = root?.height ?? 1080
  // The picture keeps a margin from its panel, which closes up as the panel gets small.
  const pad = Math.max(0, Math.min(STAGE_PAD, (Math.min(size.width, size.height) - 48) / 10))
  const scale = Math.max(
    0.01,
    Math.min((size.width - pad * 2) / width, (size.height - pad * 2) / height)
  )
  const left = (size.width - width * scale) / 2
  const top = (size.height - height * scale) / 2

  return (
    <div ref={container} className="relative min-h-0 flex-1 overflow-hidden" data-testid="stage">
      {size.width > 0 && (
        <div
          className="absolute overflow-hidden bg-black shadow-[0_1px_2px_rgb(0_0_0/0.1),0_6px_14px_-8px_rgb(0_0_0/0.18)]"
          style={{ left, top, width: width * scale, height: height * scale, borderRadius: pad / 2 }}
        >
          {frames.map((frame) => (
            <iframe
              key={frame.id}
              ref={(node) => {
                if (node) elements.current.set(frame.id, node)
                else elements.current.delete(frame.id)
              }}
              src={frame.url}
              title="Preview"
              sandbox="allow-scripts allow-same-origin"
              allow="autoplay"
              tabIndex={-1}
              data-active={frame.id === activeId || undefined}
              className={cn(
                "pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-black",
                frame.id === activeId || activeId === null ? "z-[1]" : "invisible z-0"
              )}
              style={{ width, height, transform: `scale(${scale})` }}
            />
          ))}
          <button
            aria-label={compact ? "Show the preview" : "Play or pause"}
            tabIndex={-1}
            data-testid="stage-button"
            className={cn("absolute inset-0 z-[2] outline-none", compact ? "cursor-pointer" : "cursor-default")}
            onClick={() => {
              if (compact) useView.getState().setMinimized(false)
              else useEditor.getState().togglePlay()
            }}
          />
          <TrimFrame />
        </div>
      )}
      {!root && <MissingComposition />}
      {root && !loaded && !compact && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-muted-foreground">
          Loading the preview
        </div>
      )}
    </div>
  )
}

function MissingComposition() {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-card p-8 text-center">
      <p className="text-lg font-semibold">Chop can't find a composition in index.html</p>
      <p className="max-w-sm text-muted-foreground">
        The file needs one element with a <code className="font-mono text-xs">data-composition-id</code>. Undo the last
        change, or ask Chop to repair it.
      </p>
      <Button
        onClick={() => {
          const chat = useChat.getState()
          chat.setDraft("index.html no longer has a valid composition root. Please repair it.")
          chat.focus()
        }}
      >
        Ask Chop to repair it
      </Button>
    </div>
  )
}

/** `compact` is the preview shrunk into the title bar: no margin, and a click brings it back. */
export function Preview({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <Stage compact={compact} />
    </div>
  )
}

