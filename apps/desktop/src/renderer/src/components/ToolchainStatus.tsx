import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { ClaudeStatus, Toolchain } from "@shared/types"

import { api } from "@/lib/api"
import { useApp } from "@/store/app"

export function claudeSummary(claude: ClaudeStatus): { ok: boolean; title: string; detail: string } {
  switch (claude.state) {
    case "checking":
      return { ok: true, title: "Looking for Claude Code", detail: "This takes a few seconds." }
    case "ready": {
      const who = claude.account.email ?? claude.account.organization
      return {
        ok: true,
        title: `Claude Code is ready`,
        detail: who ? `${claude.account.plan}, signed in as ${who}` : claude.account.plan,
      }
    }
    case "missing":
      return { ok: false, title: "Claude Code isn't installed", detail: claude.message }
    case "signed-out":
      return { ok: false, title: "Claude Code isn't signed in", detail: claude.message }
    case "error":
      return { ok: false, title: "Claude Code didn't respond", detail: claude.message }
  }
}

function Dot({ state }: { state: "ok" | "wait" | "bad" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "mt-[5px] size-2 shrink-0 rounded-[2.5px]",
        state === "ok" && "bg-pigment-audio",
        state === "wait" && "seal-working bg-muted-foreground",
        state === "bad" && "bg-seal"
      )}
    />
  )
}

/** Claude Code, the account it is signed in to, and what to do when it can't be used. */
export function ClaudeCodeStatus({ detailed = false }: { detailed?: boolean }) {
  const toolchain = useApp((state) => state.toolchain)
  const check = useApp((state) => state.checkToolchain)
  const claude = claudeSummary(toolchain.claude)
  const state = toolchain.claude.state
  return (
    <div className="flex gap-2.5 text-sm">
      <Dot state={state === "checking" ? "wait" : claude.ok ? "ok" : "bad"} />
      <div className="min-w-0 flex-1">
        <div className="font-medium" data-testid="claude-status">
          {claude.title}
        </div>
        <div className="selectable text-muted-foreground">{claude.detail}</div>
        {detailed && toolchain.claude.state === "ready" && (
          <div className="selectable mt-0.5 truncate text-xs text-muted-foreground">
            Version {toolchain.claude.version} at {toolchain.claude.path}
          </div>
        )}
        {!claude.ok && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state === "missing" && (
              <Button
                size="xs"
                variant="secondary"
                onClick={() => void api.invoke("app:open-external", "https://code.claude.com/docs/en/setup")}
              >
                How to install it
              </Button>
            )}
            <Button size="xs" variant="secondary" onClick={() => void check()}>
              Check again
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

/** FFmpeg, which reads media and writes the exported video. `recheck` offers to look for it again. */
export function FfmpegStatus({ recheck = true }: { recheck?: boolean }) {
  const toolchain = useApp((state) => state.toolchain)
  const check = useApp((state) => state.checkToolchain)
  const ok = ffmpegReady(toolchain)
  return (
    <div className="flex gap-2.5 text-sm">
      <Dot state={ok ? "ok" : "bad"} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{ok ? "FFmpeg is ready" : "FFmpeg isn't installed"}</div>
        <div className="selectable text-muted-foreground">
          {ok ? (
            (toolchain.ffmpeg.version ?? toolchain.ffmpeg.path)
          ) : (
            <>
              Chop uses it to read media and export video. Install it with{" "}
              <code className="rounded bg-muted px-1 py-px font-mono text-xs">brew install ffmpeg</code>, then check
              again.
            </>
          )}
        </div>
        {!ok && recheck && (
          <Button size="xs" variant="secondary" className="mt-2" onClick={() => void check()}>
            Check again
          </Button>
        )}
      </div>
    </div>
  )
}

export function ffmpegReady(toolchain: Toolchain): boolean {
  return toolchain.ffmpeg.found && toolchain.ffprobe.found
}

/** What Chop needs from the Mac, and what to do when a piece is missing. */
export function ToolchainStatus() {
  const toolchain = useApp((state) => state.toolchain)
  return (
    <div className="flex flex-col gap-2.5" data-testid="toolchain">
      <ClaudeCodeStatus />
      {/* Claude Code's own "Check again" looks for both. */}
      {!ffmpegReady(toolchain) && <FfmpegStatus recheck={claudeSummary(toolchain.claude).ok} />}
    </div>
  )
}
