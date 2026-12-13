import { useEffect, useState } from "react"

import { EPSILON, isFree, minClipSeconds, quantize, type Clip, type EditOp } from "@workspace/composition"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { applyOps, deleteSelection, duplicateSelection, restackSelection } from "@/lib/commands"
import { duration, trimNumber } from "@/lib/time"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { useEditor } from "@/store/editor"

import { kindName } from "../timeline/ClipView"

function NumberField({
  label,
  value,
  unit,
  step,
  min,
  max,
  decimals = 2,
  disabled,
  onCommit,
  testId,
}: {
  label: string
  value: number
  unit?: string
  step: number
  min: number
  max?: number
  decimals?: number
  disabled?: boolean
  onCommit: (value: number) => void
  testId?: string
}) {
  const shown = trimNumber(value, decimals)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])

  function commit(raw: string): void {
    const parsed = Number(raw.replace(",", "."))
    if (raw.trim() === "" || !Number.isFinite(parsed)) return setText(shown)
    const next = Math.min(max ?? Infinity, Math.max(min, parsed))
    setText(trimNumber(next, decimals))
    if (Math.abs(next - value) > EPSILON / 2) onCommit(next)
  }

  return (
    <label className={cn("flex items-center gap-2 text-sm", disabled && "opacity-55")}>
      <span className="w-[76px] shrink-0 text-muted-foreground">{label}</span>
      <span className="flex h-8 min-w-0 flex-1 items-center rounded-[10px] bg-muted px-2.5 focus-within:ring-2 focus-within:ring-foreground/20">
        <input
          value={text}
          disabled={disabled}
          inputMode="decimal"
          spellCheck={false}
          data-testid={testId}
          aria-label={label}
          className="tabular w-full min-w-0 bg-transparent outline-none"
          onChange={(event) => setText(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              commit(event.currentTarget.value)
              event.currentTarget.select()
            } else if (event.key === "Escape") {
              event.preventDefault()
              setText(shown)
              event.currentTarget.blur()
            } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault()
              const direction = event.key === "ArrowUp" ? 1 : -1
              commit(String(value + direction * step * (event.shiftKey ? 10 : 1)))
            }
          }}
        />
        {unit && <span className="shrink-0 pl-1 text-muted-foreground">{unit}</span>}
      </span>
    </label>
  )
}

function AskChop({ children }: { children: string }) {
  return (
    <Button variant="secondary" className="self-start" onClick={() => useChat.getState().focus()}>
      {children}
    </Button>
  )
}

function ClipInspector({ clip }: { clip: Clip }) {
  const composition = useApp((state) => state.project!.composition)
  const fps = composition.root?.fps || 30
  const frame = 1 / fps
  const isMedia = clip.kind === "video" || clip.kind === "audio"
  const toast = useApp((state) => state.toast)

  function set(patch: Omit<Extract<EditOp, { type: "set" }>, "type" | "id">, label: string): void {
    const start = patch.start ?? clip.start
    const length = patch.duration ?? clip.duration
    const track = patch.track ?? clip.track
    if (!isFree(composition.clips, track, start, start + length, new Set([clip.key]))) {
      toast(`That would overlap another clip on track ${track + 1}.`)
      return
    }
    void applyOps([{ type: "set", id: clip.id, ...patch }], label)
  }

  const sourceLeft =
    isMedia && clip.sourceDuration !== null
      ? Math.max(minClipSeconds(fps), (clip.sourceDuration - clip.mediaStart) / clip.playbackRate)
      : undefined

  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-4" data-testid="inspector-clip">
      <div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "size-3 shrink-0 rounded-[4px]",
              clip.kind === "video" && "bg-pigment-video",
              clip.kind === "audio" && "bg-pigment-audio",
              clip.kind === "image" && "bg-pigment-image",
              clip.kind === "text" && "bg-pigment-text",
              (clip.kind === "element" || clip.kind === "composition") && "bg-pigment-other"
            )}
          />
          <span className="truncate text-base font-semibold">{clip.label}</span>
        </div>
        <div className="selectable mt-1 truncate text-xs text-muted-foreground">
          {kindName(clip.kind)}
          {clip.id ? (
            <>
              , <code className="font-mono text-2xs">#{clip.id}</code>
            </>
          ) : (
            ", no id"
          )}
        </div>
      </div>

      {!clip.editable && (
        <div className="flex flex-col gap-2.5 rounded-2xl bg-muted p-3.5 text-sm">
          <p>
            {clip.id
              ? "Another element shares this one's id, so Chop can't tell them apart on the timeline."
              : "This element has no id, so the timeline can't change it."}{" "}
            Chop can fix that for you.
          </p>
          <Button
            size="sm"
            className="self-start"
            onClick={() => {
              const chat = useChat.getState()
              chat.setDraft("Give every timed element in the composition a unique id so I can edit them on the timeline.")
              chat.focus()
            }}
          >
            Ask Chop to fix it
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <NumberField
          label="Start"
          unit="s"
          value={clip.start}
          step={frame}
          min={0}
          disabled={!clip.editable}
          testId="field-start"
          onCommit={(value) => set({ start: quantize(value, fps) }, "Move clip")}
        />
        <NumberField
          label="Length"
          unit="s"
          value={clip.duration}
          step={frame}
          min={minClipSeconds(fps)}
          max={sourceLeft}
          disabled={!clip.editable}
          testId="field-length"
          onCommit={(value) => set({ duration: Math.max(minClipSeconds(fps), quantize(value, fps)) }, "Change clip length")}
        />
        <NumberField
          label="Track"
          value={clip.track + 1}
          step={1}
          min={1}
          max={99}
          decimals={0}
          disabled={!clip.editable}
          onCommit={(value) => set({ track: Math.round(value) - 1 }, "Move clip")}
        />
        {clip.kind !== "audio" && (
          <div className={cn("flex items-center gap-2 text-sm", !clip.editable && "opacity-55")}>
            <span className="w-[76px] shrink-0 text-muted-foreground">Layer</span>
            <div className="flex min-w-0 flex-1 gap-1.5">
              <Button
                variant="secondary"
                className="flex-1 rounded-[10px] px-2"
                disabled={!clip.editable}
                data-testid="bring-to-front"
                onClick={() => void restackSelection("front")}
              >
                To front
              </Button>
              <Button
                variant="secondary"
                className="flex-1 rounded-[10px] px-2"
                disabled={!clip.editable}
                data-testid="send-to-back"
                onClick={() => void restackSelection("back")}
              >
                To back
              </Button>
            </div>
          </div>
        )}
      </div>

      {isMedia && (
        <div className="flex flex-col gap-1.5">
          <NumberField
            label="Source in"
            unit="s"
            value={clip.mediaStart}
            step={frame}
            min={0}
            max={clip.sourceDuration !== null ? Math.max(0, clip.sourceDuration - clip.duration * clip.playbackRate) : undefined}
            disabled={!clip.editable}
            onCommit={(value) => set({ mediaStart: value }, "Change source in-point")}
          />
          <NumberField
            label="Speed"
            unit="×"
            value={clip.playbackRate}
            step={0.25}
            min={0.1}
            max={8}
            disabled={!clip.editable}
            onCommit={(value) => set({ playbackRate: value }, "Change clip speed")}
          />
          {clip.hasAudio && (
            <NumberField
              label="Volume"
              unit="%"
              value={Math.round((clip.volume ?? 1) * 100)}
              step={5}
              min={0}
              max={100}
              decimals={0}
              disabled={!clip.editable}
              onCommit={(value) => set({ volume: value / 100 }, "Change clip volume")}
            />
          )}
          {clip.sourceDuration !== null && (
            <p className="pt-1 text-xs text-muted-foreground">The source file is {duration(clip.sourceDuration)} long.</p>
          )}
        </div>
      )}

      {clip.startExpr && (
        <p className="selectable text-xs text-muted-foreground">
          This clip starts relative to another one (<code className="font-mono text-2xs">{clip.startExpr}</code>).
          Moving it here pins it to a fixed time.
        </p>
      )}

      {!isMedia && clip.kind !== "image" && clip.editable && (
        <p className="text-xs text-muted-foreground">
          Moving or trimming changes when this element is on screen. Its animation is written in code, so ask Chop to
          change how it moves or looks.
        </p>
      )}

      <AskChop>Ask Chop about this clip</AskChop>
    </div>
  )
}

function CompositionInspector() {
  const composition = useApp((state) => state.project!.composition)
  const root = composition.root
  if (!root) {
    return <p className="px-4 pt-1 text-sm text-muted-foreground">There is no composition to inspect.</p>
  }
  const lastEnd = composition.clips.reduce((end, clip) => Math.max(end, clip.end), 0)
  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-4" data-testid="inspector-composition">
      <div>
        <div className="text-base font-semibold">Composition</div>
        <div className="mt-1 text-xs text-muted-foreground tabular">
          {root.width} × {root.height}, {root.fps} frames per second
        </div>
      </div>
      <NumberField
        label="Length"
        unit="s"
        value={root.duration}
        step={1}
        min={Math.max(1 / root.fps, lastEnd)}
        max={24 * 3600}
        testId="field-composition-length"
        onCommit={(value) => void applyOps([{ type: "setRootDuration", duration: value }], "Change composition length")}
      />
      <p className="-mt-2 text-xs text-muted-foreground">
        The export is this long. It grows on its own when a clip runs past the end
        {lastEnd > 0 ? `, and can't be shorter than the last clip (${trimNumber(lastEnd)}s).` : "."}
      </p>
      <p className="text-xs text-muted-foreground">Select a clip on the timeline to change it.</p>
    </div>
  )
}

export function Inspector() {
  const selection = useEditor((state) => state.selection)
  const clips = useApp((state) => state.project!.composition.clips)
  const chosen = clips.filter((clip) => selection.includes(clip.key))

  if (chosen.length === 0) return <CompositionInspector />
  if (chosen.length === 1) return <ClipInspector clip={chosen[0]!} />
  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-4" data-testid="inspector-multi">
      <div className="text-base font-semibold">{chosen.length} clips selected</div>
      <p className="-mt-2 text-xs text-muted-foreground">Drag any of them on the timeline to move them together.</p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => void duplicateSelection()}>
          Duplicate
        </Button>
        <Button variant="secondary" onClick={() => void deleteSelection()}>
          Delete
        </Button>
      </div>
      <AskChop>Ask Chop about these clips</AskChop>
    </div>
  )
}
