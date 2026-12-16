import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import {
  ComputerTerminal01Icon,
  InformationCircleIcon,
  PaintBoardIcon,
  SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

import type { PermissionLevel, ThemeSetting, Toolchain } from "@shared/types"

import { api } from "@/lib/api"
import { useApp } from "@/store/app"

import { Segmented } from "../Segmented"
import { ClaudeCodeStatus, claudeSummary, ffmpegReady, FfmpegStatus } from "../ToolchainStatus"
import { Icon, Seal } from "../ui"
import { Wordmark } from "../Wordmark"

export const PERMISSIONS: { value: PermissionLevel; label: string; hint: string }[] = [
  { value: "ask", label: "Ask first", hint: "Chop asks before it changes a file or runs a command." },
  { value: "edit", label: "Edit freely", hint: "Chop edits this project's files on its own and asks before running commands." },
  { value: "full", label: "Don't ask", hint: "Chop never asks. It can change any file and run any command your account can." },
]

/** Something with a name and, under it, what it means. What changes it sits at the far end, or below when it is wide. */
function Row({
  title,
  hint,
  control,
  children,
}: {
  title: string
  hint?: ReactNode
  control?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center gap-6">
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-medium">{title}</h4>
          {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
        </div>
        {control}
      </div>
      {children}
    </section>
  )
}

/** A row that is on or off. All of it is the switch's label. */
function SwitchRow({
  title,
  hint,
  checked,
  onChange,
  testid,
}: {
  title: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
  testid: string
}) {
  return (
    <label className="flex items-center gap-6">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} data-testid={testid} />
    </label>
  )
}

function General() {
  const settings = useApp((state) => state.settings)
  const setSettings = useApp((state) => state.setSettings)
  return (
    <>
      <Row
        title="New projects"
        hint={
          <span className="block truncate" title={settings.projectsDir}>
            {settings.projectsDir.replace(/^\/Users\/[^/]+/, "~")}
          </span>
        }
        control={
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const chosen = await api.invoke("app:choose-folder", "Choose where new projects go").catch(() => null)
              if (chosen) void setSettings({ projectsDir: chosen })
            }}
          >
            Change
          </Button>
        }
      />
      <SwitchRow
        title="Snapping"
        hint="Clips line up with each other and the playhead as you move them."
        checked={settings.snapping}
        onChange={(snapping) => void setSettings({ snapping })}
        testid="setting-snapping"
      />
      <Row title="Reading and exporting video">
        <FfmpegStatus />
      </Row>
    </>
  )
}

function Appearance() {
  const settings = useApp((state) => state.settings)
  const setSettings = useApp((state) => state.setSettings)
  return (
    <>
      <Row title="Theme">
        <Segmented<ThemeSetting>
          label="Theme"
          value={settings.theme}
          onChange={(theme) => void setSettings({ theme })}
          options={[
            { value: "system", label: "Match macOS" },
            { value: "light", label: "Paper" },
            { value: "dark", label: "Ink" },
          ]}
        />
      </Row>
      <SwitchRow
        title="Paper desk"
        hint="The desk behind the panels has the grain of a sheet of paper."
        checked={settings.paper}
        onChange={(paper) => void setSettings({ paper })}
        testid="setting-paper"
      />
      <SwitchRow
        title="Koi"
        hint="Fish drift behind a new chat until the first message."
        checked={settings.koi}
        onChange={(koi) => void setSettings({ koi })}
        testid="setting-koi"
      />
    </>
  )
}

function ClaudeCode() {
  const settings = useApp((state) => state.settings)
  const setSettings = useApp((state) => state.setSettings)
  const [path, setPath] = useState(settings.claudePath ?? "")
  const permission = PERMISSIONS.find((item) => item.value === settings.permission)

  useEffect(() => setPath(settings.claudePath ?? ""), [settings.claudePath])

  function commitPath(): void {
    const next = path.trim() || null
    if (next !== settings.claudePath) void setSettings({ claudePath: next })
  }

  return (
    <>
      <Row
        title="Connection"
        hint="Chop works through the Claude Code already on this Mac, with the account it is signed in to. It never sees your password and adds no account of its own."
      >
        <ClaudeCodeStatus detailed />
      </Row>
      <Row title="When Chop wants to change something" hint={permission?.hint}>
        <Segmented<PermissionLevel>
          label="When Chop wants to change something"
          value={settings.permission}
          onChange={(next) => void setSettings({ permission: next })}
          options={PERMISSIONS.map(({ value, label }) => ({ value, label }))}
        />
      </Row>
      <Row
        title="Path to claude"
        hint={
          <>
            Leave empty unless Chop picks the wrong one. To sign in, run <code className="font-mono">claude</code> in
            Terminal.
          </>
        }
      >
        <Input
          aria-label="Path to claude"
          value={path}
          placeholder="Found automatically"
          spellCheck={false}
          className="font-mono text-xs"
          onChange={(event) => setPath(event.target.value)}
          onBlur={commitPath}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              commitPath()
            }
          }}
        />
      </Row>
    </>
  )
}

function About() {
  const version = useApp((state) => state.version)
  return (
    <div className="flex flex-col items-start">
      <Seal size={64} className="-ml-1" />
      <Wordmark className="mt-5 h-10 w-auto text-foreground" />
      <p className="mt-4 text-sm text-muted-foreground">Version {version}. Free and open source.</p>
      <p className="mt-3 max-w-[44ch] text-sm text-muted-foreground">
        Your projects stay on this Mac. Video is composed and rendered with{" "}
        <button
          className="underline underline-offset-2 hover:text-foreground"
          onClick={() => void api.invoke("app:open-external", "https://github.com/heygen-com/hyperframes")}
        >
          HyperFrames
        </button>
        . Set in Allo.
      </p>
    </div>
  )
}

const TABS = [
  { value: "general", label: "General", icon: SlidersHorizontalIcon, Pane: General },
  { value: "appearance", label: "Appearance", icon: PaintBoardIcon, Pane: Appearance },
  { value: "claude", label: "Claude Code", icon: ComputerTerminal01Icon, Pane: ClaudeCode },
  { value: "about", label: "About", icon: InformationCircleIcon, Pane: About },
] as const

type Tab = (typeof TABS)[number]["value"]

/** Someone who opens Settings while a piece Chop needs is missing is most likely here about that. */
function tabInTrouble(toolchain: Toolchain): Tab | null {
  if (!claudeSummary(toolchain.claude).ok) return "claude"
  if (toolchain.claude.state !== "checking" && !ffmpegReady(toolchain)) return "general"
  return null
}

export function SettingsDialog() {
  const open = useApp((state) => state.dialog === "settings")
  const openDialog = useApp((state) => state.openDialog)
  const [tab, setTab] = useState<Tab>("general")
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const trouble = tabInTrouble(useApp.getState().toolchain)
    if (trouble) setTab(trouble)
  }, [open])

  function onTabKey(event: KeyboardEvent): void {
    const at = TABS.findIndex((item) => item.value === tab)
    const last = TABS.length - 1
    const next = { ArrowDown: at === last ? 0 : at + 1, ArrowUp: at === 0 ? last : at - 1, Home: 0, End: last }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setTab(TABS[next]!.value)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }

  const { label, Pane } = TABS.find((item) => item.value === tab)!

  return (
    <Dialog open={open} onOpenChange={(next) => !next && openDialog(null)}>
      {/* One size whichever tab is open, so the window does not jump about under the pointer. */}
      <DialogContent
        className="h-[min(540px,calc(100vh-4rem))] grid-cols-[188px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden bg-card p-0 sm:max-w-[720px]"
        data-testid="settings-dialog"
      >
        <div className="flex flex-col bg-muted p-3">
          <DialogTitle className="px-2.5 pt-2 pb-4">Settings</DialogTitle>
          <div
            ref={list}
            role="tablist"
            aria-label="Settings"
            aria-orientation="vertical"
            className="flex flex-col gap-0.5"
            onKeyDown={onTabKey}
          >
            {TABS.map((item) => (
              <button
                key={item.value}
                role="tab"
                id={`settings-tab-${item.value}`}
                aria-selected={item.value === tab}
                aria-controls="settings-pane"
                tabIndex={item.value === tab ? 0 : -1}
                data-testid={`settings-tab-${item.value}`}
                onClick={() => setTab(item.value)}
                className={cn(
                  "flex h-9 items-center gap-2.5 rounded-xl px-2.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  item.value === tab
                    ? "bg-card font-medium text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-foreground/15 dark:shadow-none"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon icon={item.icon} />
                {item.label}
              </button>
            ))}
          </div>
          <DialogDescription className="mt-auto px-2.5 pb-1.5 text-xs">
            These apply to every project on this Mac.
          </DialogDescription>
        </div>
        <div
          role="tabpanel"
          id="settings-pane"
          aria-labelledby={`settings-tab-${tab}`}
          className="overflow-y-auto px-7 pt-5 pb-7"
        >
          <h3 className="mb-6 text-lg font-semibold">{label}</h3>
          <div className="flex flex-col gap-7">
            <Pane />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
