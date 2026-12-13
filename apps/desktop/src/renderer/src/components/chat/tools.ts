import { trimNumber } from "@/lib/time"

export interface ToolSummary {
  /** What it is doing, and what it did: "Reading" and "Read". */
  doing: string
  done: string
  /** The thing acted on: a file, a command, a search. */
  target: string
  /** True when the target is code and should be set in the mono face. */
  code: boolean
  /** Longer text for the expanded row. */
  detail: string | null
}

function text(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function relative(path: string, projectPath: string): string {
  if (!path) return ""
  // The agent sees the resolved path, which on macOS can gain a /private prefix.
  for (const root of [projectPath, `/private${projectPath}`, projectPath.replace(/^\/private/, "")]) {
    if (root && path === root) return "the project folder"
    if (root && path.startsWith(`${root}/`)) return path.slice(root.length + 1)
  }
  if (path.includes("/agent-plugin/")) return path.slice(path.indexOf("/agent-plugin/") + 14)
  return path.replace(/^\/Users\/[^/]+/, "~")
}

function firstLine(value: string, limit = 120): string {
  const line = value.trim().split("\n")[0] ?? ""
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

/** The lines an edit takes out and puts in, without the unchanged lines around them. */
function diff(oldText: string, newText: string): string {
  const before = oldText.split("\n")
  const after = newText.split("\n")
  let head = 0
  while (head < before.length && head < after.length && before[head] === after[head]) head++
  let tail = 0
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++
  }
  const removed = before.slice(head, before.length - tail)
  const added = after.slice(head, after.length - tail)
  const lines = [...removed.map((line) => `- ${line}`), ...added.map((line) => `+ ${line}`)]
  return lines.slice(0, 60).join("\n")
}

/** Turns a tool call into a line a person can read at a glance. */
export function summarizeTool(name: string, input: Record<string, unknown>, projectPath: string): ToolSummary {
  const file = relative(text(input.file_path) || text(input.path) || text(input.notebook_path), projectPath)
  const make = (doing: string, done: string, target = "", code = false, detail: string | null = null): ToolSummary => ({
    doing,
    done,
    target,
    code,
    detail,
  })

  switch (name) {
    case "Read":
      return make("Reading", "Read", file)
    case "Write":
      return make("Writing", "Wrote", file, false, firstLine(text(input.content), 4000) ? text(input.content).slice(0, 4000) : null)
    case "Edit":
      return make("Editing", "Edited", file, false, diff(text(input.old_string), text(input.new_string)) || null)
    case "MultiEdit": {
      const edits = Array.isArray(input.edits) ? (input.edits as Record<string, unknown>[]) : []
      return make(
        "Editing",
        "Edited",
        file,
        false,
        edits.map((edit) => diff(text(edit.old_string), text(edit.new_string))).join("\n\n") || null
      )
    }
    case "Bash": {
      const command = text(input.command)
      const description = text(input.description)
      return description
        ? make("Running", "Ran", description, false, command)
        : make("Running", "Ran", firstLine(command, 90), true, command.includes("\n") || command.length > 90 ? command : null)
    }
    case "BashOutput":
      return make("Checking a command", "Checked a command")
    case "KillShell":
    case "TaskStop":
      return make("Stopping a command", "Stopped a command")
    case "Glob":
      return make("Looking for files", "Looked for files", text(input.pattern), true)
    case "Grep":
      return make("Searching for", "Searched for", text(input.pattern), true)
    case "Skill": {
      const skill = (text(input.skill) || text(input.command)).replace(/^chop:/, "")
      return make("Reading the guide for", "Read the guide for", skill || "this kind of work")
    }
    case "TodoWrite":
    case "TaskCreate":
    case "TaskUpdate":
      return make("Updating its plan", "Updated its plan")
    case "TaskList":
      return make("Checking its plan", "Checked its plan")
    case "WebFetch":
      return make("Reading", "Read", text(input.url).replace(/^https?:\/\//, ""))
    case "WebSearch":
      return make("Searching the web for", "Searched the web for", text(input.query))
    case "Task":
    case "Agent":
      return make("Working on", "Worked on", text(input.description) || "a side task", false, text(input.prompt) || null)
    case "AskUserQuestion":
      return make("Asking you", "Asked you", "a question")
    case "ToolSearch":
      return make("Looking for a tool", "Looked for a tool")
    case "mcp__chop__get_editor_state":
      return make("Looking at the timeline", "Looked at the timeline")
    case "mcp__chop__list_media":
      return make("Looking at your media", "Looked at your media")
    case "mcp__chop__seek":
      return make(
        "Moving the playhead",
        "Moved the playhead",
        typeof input.time === "number" ? `to ${trimNumber(input.time)}s` : ""
      )
    case "mcp__chop__select_clips": {
      const ids = Array.isArray(input.ids) ? input.ids.length : 0
      return make("Selecting", "Selected", ids === 1 ? "1 clip" : `${ids} clips`)
    }
  }
  if (name.startsWith("mcp__")) {
    const [, server = "", tool = ""] = name.split("__")
    return make("Using", "Used", `${tool.replaceAll("_", " ")} (${server})`)
  }
  return make("Using", "Used", name)
}

/**
 * The status a shell command ended with, when that is all that went wrong.
 * Claude Code marks any non-zero exit as an error, but a chain of commands
 * often ends on one that exits 1 by design (a \`grep\` with no match, a
 * \`which\` for something not installed) after the work itself succeeded.
 * The agent reads the output either way; the chat shouldn't call it a failure.
 */
export function exitCode(name: string, result: string | null): number | null {
  if (name !== "Bash" || !result) return null
  const match = /^Exit code (\d+)(?:\n|$)/.exec(result)
  return match ? Number(match[1]) : null
}

/** The headline of a permission request. */
export function permissionTitle(name: string): string {
  switch (name) {
    case "Bash":
      return "Chop wants to run a command"
    case "Write":
      return "Chop wants to create a file"
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return "Chop wants to edit a file"
    case "Read":
    case "Glob":
    case "Grep":
      return "Chop wants to read outside this project"
    case "WebFetch":
    case "WebSearch":
      return "Chop wants to go online"
    default:
      return `Chop wants to use ${name.startsWith("mcp__") ? name.split("__").slice(1).join(" / ") : name}`
  }
}
