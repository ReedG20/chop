import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk"
import { z } from "zod"

import type { EditorCommand, EditorContext } from "@shared/types"

import type { ProjectSession } from "../project/session"

export interface EditorBridge {
  context(): EditorContext
  command(command: EditorCommand): void
}

function text(value: unknown): { content: { type: "text"; text: string }[] } {
  return {
    content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
  }
}

function fail(message: string): { content: { type: "text"; text: string }[]; isError: true } {
  return { content: [{ type: "text", text: message }], isError: true }
}

/**
 * Tools that exist only inside Chop, served to Claude Code from this process.
 * They cover what the agent cannot get from the files alone: what the person
 * is looking at, and a way to point at something in their editor.
 */
export function createChopTools(project: ProjectSession, editor: EditorBridge) {
  return createSdkMcpServer({
    name: "chop",
    version: "1.0.0",
    // Four small tools: in the prompt from the start, not behind a search.
    alwaysLoad: true,
    instructions:
      "Tools for the Chop editor the user has open: read what they are looking at, move their playhead, select clips, and list project media.",
    tools: [
      tool(
        "get_editor_state",
        "Returns the playhead time, the selected clips, and the timeline as Chop shows it: every clip with its id, kind, start, duration and track. Faster than reading index.html when you only need timing.",
        {},
        async () => {
          const { root, clips, issues } = project.currentComposition
          const context = editor.context()
          return text({
            playhead: context.playhead,
            playing: context.playing,
            selection: context.selection,
            composition: root
              ? { width: root.width, height: root.height, fps: root.fps, duration: root.duration }
              : null,
            clips: clips.map((clip) => ({
              id: clip.id || null,
              kind: clip.kind,
              label: clip.label,
              start: clip.start,
              duration: clip.duration,
              track: clip.track,
              ...(clip.src ? { src: clip.src } : {}),
              ...(clip.mediaStart ? { mediaStart: clip.mediaStart } : {}),
              ...(clip.editable ? {} : { note: "no unique id: the timeline cannot edit this" }),
            })),
            ...(issues.length ? { problems: issues.map((issue) => issue.message) } : {}),
          })
        },
        { annotations: { readOnlyHint: true } }
      ),
      tool(
        "seek",
        "Moves the user's playhead to a time in seconds, so the preview shows that moment. Use it to show them what you changed.",
        { time: z.number().min(0).describe("Seconds from the start of the video") },
        async ({ time }) => {
          const duration = project.currentComposition.duration
          const target = Math.min(time, duration)
          editor.command({ type: "seek", time: target })
          return text(`Playhead moved to ${target}s.`)
        }
      ),
      tool(
        "select_clips",
        "Selects clips on the user's timeline by element id, replacing the current selection. Pass an empty list to clear it.",
        { ids: z.array(z.string()).describe("Element ids, without the leading #") },
        async ({ ids }) => {
          const known = new Set(
            project.currentComposition.clips.filter((clip) => clip.editable).map((clip) => clip.id)
          )
          const clean = ids.map((id) => id.replace(/^#/, ""))
          const missing = clean.filter((id) => !known.has(id))
          if (missing.length > 0) {
            return fail(`No clip on the timeline has id: ${missing.join(", ")}.`)
          }
          editor.command({ type: "select", ids: clean })
          return text(clean.length ? `Selected ${clean.map((id) => `#${id}`).join(", ")}.` : "Selection cleared.")
        }
      ),
      tool(
        "list_media",
        "Lists the project's media with kind, duration in seconds, pixel size and whether each carries audio: the person's own files in assets/, and anything made for the edit in generated/ (marked madeForTheEdit).",
        {},
        async () =>
          text(
            project.currentAssets.map((asset) => ({
              path: asset.path,
              kind: asset.kind,
              ...(asset.duration === null ? {} : { duration: Math.round(asset.duration * 1000) / 1000 }),
              ...(asset.width && asset.height ? { width: asset.width, height: asset.height } : {}),
              ...(asset.kind === "video" ? { hasAudio: asset.hasAudio } : {}),
              ...(asset.generated ? { madeForTheEdit: true } : {}),
              ...(asset.readable ? {} : { note: "could not be read; it may be corrupt or an unsupported format" }),
            }))
          ),
        { annotations: { readOnlyHint: true } }
      ),
    ],
  })
}

/**
 * The built-in Claude Code tools an editing session gets. Left out on
 * purpose: subagents (they don't get Chop's tools, and double the cost of a
 * turn), tool search (nothing is deferred), and everything that schedules,
 * publishes or reaches outside the project, such as cron jobs, push
 * notifications, artifacts, worktrees and workflows.
 */
export const AGENT_TOOLS = [
  "Bash",
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
  "Skill",
  "AskUserQuestion",
  "TaskCreate",
  "TaskUpdate",
  "TaskList",
  "TaskStop",
  "WebFetch",
  "WebSearch",
]

/** The only skill a session can load: Chop's own. */
export const AGENT_SKILLS = ["chop:video"]

/** Tool names as Claude Code sees them, for the allow list. */
export const CHOP_TOOL_NAMES = [
  "mcp__chop__get_editor_state",
  "mcp__chop__seek",
  "mcp__chop__select_clips",
  "mcp__chop__list_media",
]
