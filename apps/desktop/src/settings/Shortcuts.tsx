import { useRef } from "react"
import { keyLabel } from "../platform"
import { Section, Value } from "./controls"
import type { Shortcut } from "./preferences"

export type Recording = { id: string; warning: string } | undefined
type Props = {
  shortcuts: Shortcut[]
  recording: Recording
  record: (id?: string) => void
  reset: (id: string) => void
}

function Row({
  item,
  recording,
  record,
  reset,
}: Omit<Props, "shortcuts"> & { item: Shortcut }) {
  const change = useRef<HTMLButtonElement>(null)
  const active = recording?.id === item.id
  return (
    <div className="line shortcut">
      <span>{item.label}</span>
      {item.keys !== item.standard && !active && (
        <button
          className="link"
          data-reset={item.id}
          aria-label={"Reset " + item.label}
          title={"Restore " + keyLabel(item.standard)}
          onClick={() => {
            // This button goes away. Keep keyboard focus in its row.
            change.current?.focus()
            reset(item.id)
          }}
        >
          Reset
        </button>
      )}
      <button
        ref={change}
        className="keys"
        data-record={item.id}
        data-recording={active || undefined}
        aria-label={`Change ${item.label}, ${active ? "recording" : keyLabel(item.keys)}`}
        onClick={() => record(active ? undefined : item.id)}
      >
        {active ? "Press keys…" : keyLabel(item.keys)}
      </button>
      {active && (
        <small role="status" data-warning={recording.warning ? "" : undefined}>
          {recording.warning || "Press Escape to cancel."}
        </small>
      )}
    </div>
  )
}

export function Shortcuts({ shortcuts, ...actions }: Props) {
  const rows = (playback: boolean) =>
    shortcuts
      .filter((item) => item.playback === playback)
      .map((item) => <Row key={item.id} item={item} {...actions} />)
  return (
    <>
      <Section>
        <div className="line">
          <span>Select a shortcut, then press new keys.</span>
          <button
            data-reset="all"
            disabled={shortcuts.every((item) => item.keys === item.standard)}
            onClick={() => actions.reset("all")}
          >
            Reset All
          </button>
        </div>
      </Section>
      <Section title="Workspace">{rows(false)}</Section>
      <Section title="Playback">{rows(true)}</Section>
      <Section title="Other controls">
        <Value label="Settings" value={keyLabel("⌘,")} />
        <Value label="Recent tabs" value={keyLabel("⌃Tab")} />
        <Value label="Reverse tab order" value={keyLabel("⌃⇧Tab")} />
        <Value label="Line break" value={keyLabel("⇧Return")} />
        <Value label="Select a range" value={keyLabel("⇧Drag")} />
      </Section>
    </>
  )
}
