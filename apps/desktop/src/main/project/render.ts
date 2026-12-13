import { spawn, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { dirname } from "node:path"

import type { RenderRequest, RenderState } from "@shared/types"

import { hyperframesCliPath, hyperframesEnv } from "../agent/env"

const QUALITY: Record<RenderRequest["quality"], string> = {
  draft: "draft",
  standard: "looks",
  high: "delivery",
}

const STAGES: Record<string, string> = {
  compile: "Preparing the composition",
  extract_video: "Reading footage",
  process_audio: "Mixing audio",
  start_browsers: "Starting the renderer",
  capture: "Rendering frames",
  encode: "Encoding",
  assemble: "Finishing the file",
}

/**
 * Exports a project by running the bundled HyperFrames CLI on Electron's own
 * Node. Rendering lives in a child process on purpose: it drives headless
 * Chrome and FFmpeg for minutes at a time, and cancelling it is just a kill.
 */
export class RenderJob {
  private child: ChildProcess | null = null
  private cancelled = false
  private current: RenderState = { status: "idle" }

  constructor(private readonly onState: (state: RenderState) => void) {}

  get state(): RenderState {
    return this.current
  }

  get running(): boolean {
    return this.child !== null
  }

  private set(state: RenderState): void {
    this.current = state
    this.onState(state)
  }

  async start(projectDir: string, request: RenderRequest): Promise<void> {
    if (this.child) return
    this.cancelled = false
    const started = Date.now()
    await mkdir(dirname(request.outputPath), { recursive: true })
    this.set({ status: "running", percent: 0, stage: "Starting", outputPath: request.outputPath })

    const child = spawn(
      process.execPath,
      [
        hyperframesCliPath(),
        "render",
        projectDir,
        "--output", request.outputPath,
        "--quality", QUALITY[request.quality],
        "--fps", String(request.fps),
        "--format", "mp4",
      ],
      {
        cwd: projectDir,
        env: { ...process.env, ...hyperframesEnv(), ELECTRON_RUN_AS_NODE: "1", NO_COLOR: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      }
    )
    this.child = child

    let log = ""
    let buffered = ""
    const keep = (text: string): void => {
      log = (log + text).slice(-6000)
    }
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      buffered += chunk
      const lines = buffered.split("\n")
      buffered = lines.pop() ?? ""
      for (const line of lines) {
        const at = line.indexOf("@hf-progress ")
        if (at < 0) {
          keep(`${line}\n`)
          continue
        }
        try {
          const event = JSON.parse(line.slice(at + 13)) as { code?: string; pct?: number }
          if (this.current.status !== "running") continue
          this.set({
            ...this.current,
            percent: Math.max(0, Math.min(100, Number(event.pct) || 0)),
            stage: STAGES[event.code ?? ""] ?? this.current.stage,
          })
        } catch {
          // A progress line Chop doesn't understand is not worth failing over.
        }
      }
    })
    child.stderr?.setEncoding("utf8").on("data", keep)

    child.on("error", (error) => {
      this.child = null
      this.set({ status: "failed", message: error.message, log })
    })
    child.on("close", (code) => {
      this.child = null
      if (this.cancelled) {
        this.set({ status: "cancelled" })
      } else if (code === 0 && existsSync(request.outputPath)) {
        this.set({
          status: "done",
          outputPath: request.outputPath,
          seconds: Math.round((Date.now() - started) / 1000),
        })
      } else {
        this.set({ status: "failed", message: failureMessage(log), log: log.trim() })
      }
    })
  }

  cancel(): void {
    if (!this.child) return
    this.cancelled = true
    this.child.kill("SIGTERM")
    const child = this.child
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL")
    }, 3000)
  }
}

function failureMessage(log: string): string {
  if (/ffmpeg|ffprobe/i.test(log) && /not found|ENOENT|install/i.test(log)) {
    return "FFmpeg is needed to export. Install it with `brew install ffmpeg`, then try again."
  }
  const marked = log
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("✗") || /^error[:\s]/i.test(line))
    .at(-1)
  return marked?.replace(/^✗\s*/, "") ?? "The export stopped before it finished."
}
