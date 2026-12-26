import { useState } from "react"
import { device } from "../platform"
import { Section, Select } from "./controls"
import { send, type Preferences } from "./preferences"

const effortName = (id: string) =>
  id === "xhigh" ? "Extra high" : id[0].toUpperCase() + id.slice(1)

const permissionDetail: Record<string, string> = {
  ask: "The agent asks before running commands or writing files.",
  edit: "The agent edits videos in the thread and asks before most commands.",
  quiet:
    "The agent edits videos in the thread. Chop denies every other request.",
  full: `The agent runs any command and changes any file on this ${device} without asking.`,
  auto: "Your agent reviews its own commands, runs routine ones and asks about risky ones.",
}

function DefaultModel({ state }: { state: Preferences }) {
  const { model, choices, older, reasoning } = state
  const [custom, setCustom] = useState<string>()
  const id = custom?.trim() ?? ""
  const valid = id.length <= 120 && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/.test(id)
  const label = (id: string) => state.labels[id] ?? id
  const option = (id: string) => (
    <option key={id} value={id}>
      {label(id)}
    </option>
  )
  // No model ID can start with a space.
  const other = " other"
  return (
    <>
      <Select
        label="Default model"
        value={model}
        onChange={(value) => {
          if (value === other) return setCustom((old) => old ?? "")
          setCustom(undefined)
          send("model", value)
        }}
      >
        <option value="">
          {reasoning.defaultModel
            ? "Automatic · " + reasoning.defaultModel
            : reasoning.automatic}
        </option>
        {choices.map(option)}
        {model && ![...choices, ...older].includes(model) && option(model)}
        {older.length > 0 && (
          <optgroup label="Older models">{older.map(option)}</optgroup>
        )}
        <hr />
        <option value={other}>Other model…</option>
      </Select>
      {custom !== undefined && (
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            send("model", id)
            setCustom(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return
            e.preventDefault()
            setCustom(undefined)
          }}
        >
          <input
            type="text"
            autoFocus
            aria-label="Custom model ID"
            placeholder="CLI model ID"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <button type="button" onClick={() => setCustom(undefined)}>
            Cancel
          </button>
          <button disabled={!valid}>Use model</button>
        </form>
      )}
    </>
  )
}

export function Agents({ state }: { state: Preferences }) {
  const { reasoning, permissions } = state
  return (
    <>
      <Section
        title="New threads"
        footer={
          <p>
            Use the picker in chat to change the model for just that thread.
          </p>
        }
      >
        <Select
          label="Default agent"
          value={state.provider}
          onChange={(value) => send("provider", value)}
        >
          <option value="codex">Codex</option>
          <option value="claude">Claude Code</option>
        </Select>
        <DefaultModel key={state.provider} state={state} />
        <Select
          label="Default reasoning"
          value={reasoning.effort}
          onChange={(value) => send("effort", value)}
        >
          <option value="">
            {reasoning.defaultEffort
              ? "Automatic · " + effortName(reasoning.defaultEffort)
              : reasoning.automatic}
          </option>
          {reasoning.options.map((id) => (
            <option key={id} value={id}>
              {effortName(id)}
            </option>
          ))}
        </Select>
      </Section>
      <Section
        title="Permissions"
        footer={
          <>
            <p>{permissionDetail[permissions] ?? permissionDetail.auto}</p>
            <p>
              Changes apply on the next message. Your agent can read local files
              in every mode. Only open trusted projects.
            </p>
          </>
        }
      >
        <Select
          label="Permission mode"
          value={permissions}
          onChange={(value) => send("permissions", value)}
        >
          <option value="ask">Ask first</option>
          <option value="edit">Auto-accept edits</option>
          <option value="auto">Auto</option>
          <option value="full">Full access</option>
          {/* Kept for anyone who chose it before the modes above. */}
          {permissions === "quiet" && (
            <option value="quiet">Edits only, deny the rest</option>
          )}
        </Select>
      </Section>
    </>
  )
}
