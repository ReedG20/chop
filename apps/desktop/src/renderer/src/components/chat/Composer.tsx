import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Add01Icon, ArrowDown01Icon, ArrowUp02Icon, Cancel01Icon } from "@hugeicons/core-free-icons"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import type { PermissionLevel } from "@shared/types"

import { useDrop } from "@/lib/drop"
import { useFileDrag } from "@/lib/useFileDrag"
import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { useEditor } from "@/store/editor"

import { PERMISSIONS } from "../dialogs/Settings"
import { Icon, IconButton } from "../ui"
import { AttachmentChip } from "./Attachments"

const DEFAULT = "__default__"

function PickerButton({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <DropdownMenuTrigger
      aria-label={label}
      className="flex h-7 max-w-[160px] items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground outline-none hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-foreground/[0.07] aria-expanded:text-foreground"
    >
      <span className="truncate">{children}</span>
      <Icon icon={ArrowDown01Icon} size={12} className="shrink-0 opacity-70" />
    </DropdownMenuTrigger>
  )
}

function ModelPicker() {
  const claude = useApp((state) => state.toolchain.claude)
  const model = useApp((state) => state.settings.model)
  const effort = useApp((state) => state.settings.effort)
  const setSettings = useApp((state) => state.setSettings)
  if (claude.state !== "ready" || claude.models.length === 0) return null
  const current = claude.models.find((item) => item.value === model) ?? null
  const efforts = (current ?? claude.models[0])?.efforts ?? []

  return (
    <DropdownMenu>
      <PickerButton label="Model">
        {current ? current.label : "Default model"}
        {effort && efforts.includes(effort) ? `, ${effort}` : ""}
      </PickerButton>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Model</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={current ? current.value : DEFAULT}
            onValueChange={(value) => void setSettings({ model: value === DEFAULT ? null : String(value) })}
          >
            <DropdownMenuRadioItem value={DEFAULT}>Claude Code's default</DropdownMenuRadioItem>
            {claude.models.map((item) => (
              <DropdownMenuRadioItem key={item.value} value={item.value} title={item.description}>
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {efforts.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Thinking effort</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={effort && efforts.includes(effort) ? effort : DEFAULT}
                onValueChange={(value) => void setSettings({ effort: value === DEFAULT ? null : String(value) })}
              >
                <DropdownMenuRadioItem value={DEFAULT}>Default</DropdownMenuRadioItem>
                {efforts.map((item) => (
                  <DropdownMenuRadioItem key={item} value={item} className="capitalize">
                    {item}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PermissionPicker() {
  const permission = useApp((state) => state.settings.permission)
  const setSettings = useApp((state) => state.setSettings)
  const current = PERMISSIONS.find((item) => item.value === permission)
  return (
    <DropdownMenu>
      <PickerButton label="When Chop wants to change something">{current?.label}</PickerButton>
      <DropdownMenuContent side="top" align="start" className="w-72">
        <DropdownMenuRadioGroup
          value={permission}
          onValueChange={(value) => void setSettings({ permission: value as PermissionLevel })}
        >
          {PERMISSIONS.map((item) => (
            <DropdownMenuRadioItem key={item.value} value={item.value} className="items-start">
              <span className="flex flex-col gap-0.5 py-0.5">
                <span className="font-medium">{item.label}</span>
                <span className="text-xs whitespace-normal text-muted-foreground">{item.hint}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SelectionChip() {
  const count = useEditor((state) => state.selection.length)
  if (count === 0) return null
  return (
    <div className="ml-1 flex items-center gap-1 self-start rounded-full bg-muted py-1 pr-1.5 pl-3 text-xs text-muted-foreground">
      <span>
        Chop can see the {count === 1 ? "clip" : `${count} clips`} you selected
      </span>
      <button
        aria-label="Deselect"
        className="rounded-full p-0.5 outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        onClick={() => useEditor.getState().select([])}
      >
        <Icon icon={Cancel01Icon} size={12} />
      </button>
    </div>
  )
}

/**
 * What is going with the message: files for Chop to look at, such as a
 * reference picture or a script. They are not the project's media, which has
 * its own place in the title bar.
 */
function Attached() {
  const attachments = useChat((state) => state.attachments)
  const attaching = useChat((state) => state.attaching)
  if (attachments.length === 0 && attaching === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5 px-2.5 pt-2.5" data-testid="attachments">
      {attachments.map((file) => (
        <AttachmentChip key={file.path} file={file} onRemove={() => useChat.getState().detach(file.path)} />
      ))}
      {attaching > 0 && (
        <span className="flex h-8 animate-pulse items-center rounded-[10px] bg-foreground/[0.07] px-2.5 text-sm text-muted-foreground">
          Attaching
        </span>
      )}
    </div>
  )
}

export function Composer({ disabled }: { disabled: boolean }) {
  const draft = useChat((state) => state.draft)
  const setDraft = useChat((state) => state.setDraft)
  const focusRequest = useChat((state) => state.focusRequest)
  const status = useChat((state) => state.thread?.status ?? "idle")
  const queued = useChat((state) => state.thread?.queued ?? 0)
  const waiting = useChat((state) => (state.thread?.requests.length ?? 0) > 0)
  const attached = useChat((state) => state.attachments.length)
  const attaching = useChat((state) => state.attaching > 0)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  /** A file from outside is over the window, and may be headed here. */
  const dragging = useFileDrag()
  /** It is over the message box: dropped here, it is attached. */
  const [over, setOver] = useState(false)
  const busy = status !== "idle"
  const canSend = (draft.trim().length > 0 || attached > 0) && !attaching && !disabled

  useLayoutEffect(() => {
    const node = area.current
    if (!node) return
    node.style.height = "0px"
    node.style.height = `${Math.min(220, Math.max(46, node.scrollHeight))}px`
  }, [draft])

  useEffect(() => {
    if (focusRequest === 0) return
    const node = area.current
    if (!node) return
    node.focus()
    node.setSelectionRange(node.value.length, node.value.length)
  }, [focusRequest])

  async function send(): Promise<void> {
    if (!canSend || sending.current) return
    sending.current = true
    const text = draft
    const files = useChat.getState().attachments
    // Clear at once so the box is ready for the next thought; put it back if sending fails.
    setDraft("")
    useChat.getState().setAttachments([])
    const sent = await useChat.getState().send(text, files)
    if (!sent) {
      if (useChat.getState().draft === "") setDraft(text)
      useChat.getState().setAttachments([...files, ...useChat.getState().attachments])
    }
    sending.current = false
  }

  function setDropping(next: boolean): void {
    setOver(next)
    useDrop.setState({ overMessage: next })
  }
  useEffect(() => () => useDrop.setState({ overMessage: false }), [])
  // The drag left the window, or ended somewhere else.
  useEffect(() => {
    if (!dragging) setDropping(false)
  }, [dragging])

  return (
    <div className="flex flex-col gap-1.5">
      <SelectionChip />
      <div
        data-testid="message-box"
        className={cn(
          "relative rounded-[22px] bg-muted transition-shadow focus-within:ring-2 focus-within:ring-foreground/15",
          // Above the veil the window draws over itself during a drag, so this reads as its own place to drop.
          dragging && "z-[60]",
          over && "ring-2 ring-foreground/40"
        )}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return
          event.preventDefault()
          event.stopPropagation()
          event.dataTransfer.dropEffect = "copy"
          if (!over) setDropping(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
        }}
        onDrop={(event) => {
          setDropping(false)
          if (event.dataTransfer.files.length === 0) return
          event.preventDefault()
          event.stopPropagation()
          void useChat.getState().attach([...event.dataTransfer.files])
          area.current?.focus()
        }}
      >
        {dragging && (
          <div
            className={cn(
              "pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[22px] bg-muted text-sm font-medium transition-colors",
              !over && "text-muted-foreground"
            )}
          >
            Drop here to attach to your message
          </div>
        )}
        <Attached />
        <textarea
          ref={area}
          value={draft}
          rows={1}
          data-testid="composer"
          aria-label="Message Chop"
          placeholder={
            waiting
              ? "Answer above, or tell Chop something else"
              : busy
                ? "Add to this while Chop works"
                : "Tell Chop what to make or change"
          }
          className="selectable block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-base leading-normal outline-none placeholder:text-muted-foreground"
          onChange={(event) => setDraft(event.target.value)}
          onPaste={(event) => {
            // A file copied in Finder, or a screenshot on the clipboard, goes with the message.
            const files = [...event.clipboardData.files]
            if (files.length === 0) return
            event.preventDefault()
            void useChat.getState().attach(files)
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send()
            } else if (event.key === "Escape") {
              event.currentTarget.blur()
            }
          }}
        />
        <div className="flex items-center gap-0.5 px-2 pb-2">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            data-testid="attach-input"
            onChange={(event) => {
              void useChat.getState().attach([...(event.target.files ?? [])])
              // So the same file can be picked again after it has been taken off.
              event.target.value = ""
            }}
          />
          <IconButton
            icon={Add01Icon}
            label="Attach files to your message"
            tooltip={false}
            size="icon-sm"
            iconSize={17}
            data-testid="attach"
            // A circle, like the send button across from it.
            className="mr-0.5 size-8 rounded-full hover:bg-foreground/[0.07]"
            onClick={() => picker.current?.click()}
          />
          <ModelPicker />
          <PermissionPicker />
          <div className="flex-1" />
          {busy && (
            <button
              aria-label="Stop"
              data-testid="stop"
              disabled={status === "stopping"}
              onClick={() => useChat.getState().stop()}
              className="flex size-8 items-center justify-center rounded-full bg-foreground text-background outline-none hover:bg-foreground/85 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50"
            >
              <span className="size-2.5 rounded-[2px] bg-background" />
            </button>
          )}
          {(!busy || draft.trim().length > 0 || attached > 0) && (
            <button
              aria-label={busy ? "Send when Chop finishes" : "Send"}
              title={busy ? "Send when Chop finishes" : undefined}
              data-testid="send"
              disabled={!canSend}
              onClick={() => void send()}
              className={cn(
                "ml-1 flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                canSend ? "bg-seal text-seal-foreground hover:brightness-110" : "bg-foreground/10 text-muted-foreground"
              )}
            >
              <Icon icon={ArrowUp02Icon} size={18} strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>
      {queued > 0 && (
        <p className="px-3 text-xs text-muted-foreground">
          {queued === 1 ? "1 message is" : `${queued} messages are`} waiting for Chop to finish.
        </p>
      )}
    </div>
  )
}
