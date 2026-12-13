import { useEffect, useState } from "react"

import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"

import type { PermissionLevel, ThemeSetting } from "@shared/types"

import { api } from "@/lib/api"
import { useApp } from "@/store/app"

import { Segmented } from "../Segmented"
import { ToolchainStatus } from "../ToolchainStatus"

export const PERMISSIONS: { value: PermissionLevel; label: string; hint: string }[] = [
  { value: "ask", label: "Ask first", hint: "Chop asks before it changes a file or runs a command." },
  { value: "edit", label: "Edit freely", hint: "Chop edits this project's files on its own and asks before running commands." },
  { value: "full", label: "Don't ask", hint: "Chop never asks. It can change any file and run any command your account can." },
]

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

export function SettingsDialog() {
  const open = useApp((state) => state.dialog === "settings")
  const openDialog = useApp((state) => state.openDialog)
  const settings = useApp((state) => state.settings)
  const setSettings = useApp((state) => state.setSettings)
  const version = useApp((state) => state.version)
  const [claudePath, setClaudePath] = useState("")

  useEffect(() => {
    if (open) setClaudePath(settings.claudePath ?? "")
  }, [open, settings.claudePath])

  function commitClaudePath(): void {
    const next = claudePath.trim() || null
    if (next !== settings.claudePath) void setSettings({ claudePath: next })
  }

  const permission = PERMISSIONS.find((item) => item.value === settings.permission)

  return (
    <Dialog open={open} onOpenChange={(next) => !next && openDialog(null)}>
      <DialogContent className="max-h-[calc(100vh-4rem)] grid-cols-[minmax(0,1fr)] gap-7 overflow-x-hidden overflow-y-auto sm:max-w-[520px]" data-testid="settings-dialog">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>These apply to every project on this Mac.</DialogDescription>
        </DialogHeader>

        <Section title="Appearance">
          <Segmented<ThemeSetting>
            label="Appearance"
            value={settings.theme}
            onChange={(theme) => void setSettings({ theme })}
            options={[
              { value: "system", label: "Match macOS" },
              { value: "light", label: "Paper" },
              { value: "dark", label: "Ink" },
            ]}
          />
        </Section>

        <Section title="Claude Code">
          <p className="-mt-1 text-sm text-muted-foreground">
            Chop works through the Claude Code already on this Mac, with the account it is signed in to. Chop never
            sees your password and adds no account of its own.
          </p>
          <ToolchainStatus detailed />
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Path to claude</span>
            <Input
              value={claudePath}
              placeholder="Found automatically"
              spellCheck={false}
              className="font-mono text-xs"
              onChange={(event) => setClaudePath(event.target.value)}
              onBlur={commitClaudePath}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  commitClaudePath()
                }
              }}
            />
            <span className="text-xs text-muted-foreground">
              Leave empty unless Chop picks the wrong one. To sign in, run <code className="font-mono">claude</code> in
              Terminal.
            </span>
          </label>
        </Section>

        <Section title="When Chop wants to change something">
          <Segmented<PermissionLevel>
            label="When Chop wants to change something"
            value={settings.permission}
            onChange={(next) => void setSettings({ permission: next })}
            options={PERMISSIONS.map(({ value, label }) => ({ value, label }))}
          />
          <p className="-mt-1 text-sm text-muted-foreground">{permission?.hint}</p>
        </Section>

        <Section title="New projects">
          <div className="flex items-center gap-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="truncate" title={settings.projectsDir}>
                {settings.projectsDir.replace(/^\/Users\/[^/]+/, "~")}
              </div>
            </div>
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
          </div>
        </Section>

        <p className="text-xs text-muted-foreground">
          Chop {version}. Video is composed and rendered with{" "}
          <button
            className="underline underline-offset-2 hover:text-foreground"
            onClick={() => void api.invoke("app:open-external", "https://github.com/heygen-com/hyperframes")}
          >
            HyperFrames
          </button>
          . Set in Allo.
        </p>
      </DialogContent>
    </Dialog>
  )
}
