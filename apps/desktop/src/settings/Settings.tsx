import {
  AiBrain01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  CommandIcon,
  HardDriveIcon,
  LibraryBigIcon,
  Settings01Icon,
  WrenchIcon,
} from "@hugeicons/core-free-icons"
import { useEffect, useEffectEvent, useState, type KeyboardEvent } from "react"
import { Icon } from "../Icon"
import { chord } from "../keybindings"
import { fileManager, keyLabel } from "../platform"
import { Agents } from "./Agents"
import { Section, Select, Switch, Value } from "./controls"
import { send, type Preferences } from "./preferences"
import { record as read } from "./recording"
import { Shortcuts, type Recording } from "./Shortcuts"
import { Storage } from "./Storage"

const icons = {
  General: Settings01Icon,
  Agents: AiBrain01Icon,
  Library: LibraryBigIcon,
  Storage: HardDriveIcon,
  Tools: WrenchIcon,
  Shortcuts: CommandIcon,
}
type Page = keyof typeof icons
const pages = Object.keys(icons) as Page[]

function General({ state }: { state: Preferences }) {
  return (
    <>
      <Section>
        <Select
          label="Appearance"
          value={state.theme}
          onChange={(value) => send("theme", value)}
        >
          <option value="system">System</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </Select>
      </Section>
      <Section
        title="Privacy"
        footer={
          <p>
            Send only success or failure to Chop after each export. No files,
            prompts, names or device IDs are included.
          </p>
        }
      >
        <div className="line">
          <Switch
            label="Share anonymous export counts"
            checked={state.shareExports}
            onChange={(on) => send("shareExports", on ? "yes" : "no")}
          />
        </div>
      </Section>
      <Section
        title="About"
        footer={<p>Chop is licensed under the GNU AGPL v3.0.</p>}
      >
        <Value label="Version" value={state.version} />
        <div className="line">
          <span>Source code</span>
          <button
            className="link"
            title="https://github.com/ReedG20/chop"
            onClick={() => window.settings.source()}
          >
            View on GitHub
          </button>
        </div>
      </Section>
    </>
  )
}

function Library({ state }: { state: Preferences }) {
  return (
    <Section
      title="Library folder"
      footer={
        <>
          <p>
            Switching leaves projects and saved styles in their current folder.
          </p>
          <p className="error" role="status">
            {state.folderError}
          </p>
        </>
      }
    >
      <div className="line path">{state.root}</div>
      <div className="line">
        <button onClick={() => send("reveal")}>Show in {fileManager}</button>
        <button onClick={() => send("choose")}>Switch folder…</button>
      </div>
    </Section>
  )
}

function Tools({ state }: { state: Preferences }) {
  return (
    <Section
      title="Local tools"
      footer={
        <p>
          Chop uses Chrome for MP4 export or downloads a private renderer on
          first export. Local transcription downloads an English speech model on
          first use. Agent detection doesn’t check sign-in.
        </p>
      }
    >
      {Object.keys(state.tools)
        .sort()
        .map((name) => (
          <Value
            key={name}
            label={name}
            value={state.tools[name] ? "Found" : "Not found"}
          />
        ))}
      <div className="line">
        <button onClick={() => send("tools")}>Check again</button>
      </div>
    </Section>
  )
}

export function Settings({ state }: { state: Preferences }) {
  const [{ history, index }, travel] = useState<{
    history: Page[]
    index: number
  }>({ history: ["General"], index: 0 })
  const [recording, setRecording] = useState<Recording>()
  const page = history[index]
  const { shortcuts } = state

  const record = (id?: string, warning = "") =>
    setRecording(id ? { id, warning } : undefined)
  function reset(id: string) {
    const item = shortcuts.find((s) => s.id === id)
    const other =
      item && shortcuts.find((s) => s.id !== id && s.keys === item.standard)
    if (other)
      return record(
        id,
        `Change “${other.label}” first to free up ${keyLabel(item.standard)}.`
      )
    record()
    send("shortcut." + id)
  }
  function visit(next: Page) {
    if (next === page) return
    record()
    travel({
      history: [...history.slice(0, index + 1), next],
      index: index + 1,
    })
  }
  function step(delta: number) {
    record()
    if (history[index + delta]) travel({ history, index: index + delta })
  }

  // Recording takes every key before the page's own controls see it.
  const capture = useEffectEvent((e: globalThis.KeyboardEvent) => {
    const item = shortcuts.find((s) => s.id === recording?.id)
    if (!item) return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    if (e.key === "Escape") return record()
    const { keys, warning } = read(e, item, shortcuts)
    if (warning) record(item.id, warning)
    if (!keys) return
    record()
    send("shortcut." + item.id, keys)
  })
  const shortcut = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return
    const keys = chord(e)
    if (e.key === "Escape" || keys === "⌘W") window.settings.close()
    else if (keys === "⌘[") step(-1)
    else if (keys === "⌘]") step(1)
    else return
    e.preventDefault()
  })
  const stop = useEffectEvent(() => record())
  useEffect(() => {
    const first = (e: globalThis.KeyboardEvent) => capture(e)
    const last = (e: globalThis.KeyboardEvent) => shortcut(e)
    const blur = () => stop()
    window.addEventListener("keydown", first, true)
    window.addEventListener("keydown", last)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", first, true)
      window.removeEventListener("keydown", last)
      window.removeEventListener("blur", blur)
    }
  }, [])
  useEffect(() => window.settings.ready(), [])
  useEffect(() => {
    document.body.dataset.page = page
    document.body.dataset.revision = String(state.revision)
  }, [page, state.revision])

  function arrows(e: KeyboardEvent) {
    const at = pages.indexOf(page)
    const next = {
      ArrowUp: at - 1,
      ArrowDown: at + 1,
      Home: 0,
      End: pages.length - 1,
    }[e.key]
    if (next === undefined || e.ctrlKey || e.altKey || e.shiftKey) return
    e.preventDefault()
    const target = pages[next]
    if (!target) return
    visit(target)
    document.getElementById("tab-" + target)?.focus()
  }

  return (
    <main>
      <div
        className="sidebar"
        role="tablist"
        aria-label="Settings"
        aria-orientation="vertical"
        onKeyDown={arrows}
      >
        {pages.map((name) => (
          <button
            key={name}
            id={"tab-" + name}
            role="tab"
            data-page={name}
            aria-selected={name === page}
            aria-controls="page"
            tabIndex={name === page ? 0 : -1}
            onClick={() => visit(name)}
          >
            <Icon icon={icons[name]} size={17} />
            {name}
          </button>
        ))}
      </div>
      <div className="surface">
        <header>
          <div role="toolbar" aria-label="History">
            <button
              aria-label="Back"
              title={`Back (${keyLabel("⌘[")})`}
              disabled={index === 0}
              onClick={() => step(-1)}
            >
              <Icon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
            </button>
            <button
              aria-label="Forward"
              title={`Forward (${keyLabel("⌘]")})`}
              disabled={index + 1 >= history.length}
              onClick={() => step(1)}
            >
              <Icon icon={ArrowRight01Icon} size={18} strokeWidth={2} />
            </button>
          </div>
          <h1>{page}</h1>
        </header>
        <div
          key={page}
          id="page"
          className="page"
          role="tabpanel"
          aria-labelledby={"tab-" + page}
        >
          {page === "General" && <General state={state} />}
          {page === "Agents" && <Agents state={state} />}
          {page === "Library" && <Library state={state} />}
          {page === "Storage" && <Storage state={state} />}
          {page === "Tools" && <Tools state={state} />}
          {page === "Shortcuts" && (
            <Shortcuts
              shortcuts={shortcuts}
              recording={recording}
              record={(id) => record(id)}
              reset={reset}
            />
          )}
        </div>
      </div>
    </main>
  )
}
