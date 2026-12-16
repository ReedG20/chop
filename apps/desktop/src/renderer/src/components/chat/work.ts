import type { MediaKind, ThreadItem } from "@shared/types"

import type { DoodleName } from "@/lib/ink/doodles"
import { hash } from "@/lib/ink/paths"

import { exitCode, summarizeTool } from "./tools"

/**
 * What Chop is doing, in an editor's terms.
 *
 * Claude Code reports its work as tool calls: commands run, files read. Read
 * one after another they say very little about a video. This turns them into
 * the work they amount to (listening to a recording, finding its pauses,
 * looking at frames, changing the edit) and gathers a run of them into one
 * block of activity with a few steps, so the chat can show the work and keep
 * the commands for anyone who asks to see them.
 */

export type WorkKind =
  | "think"
  | "listen"
  | "pauses"
  | "levels"
  | "cuts"
  | "look"
  | "measure"
  | "media"
  | "timeline"
  | "edit"
  | "captions"
  | "scene"
  | "check"
  | "render"
  | "make"
  | "guide"
  | "playhead"
  | "select"
  | "web"
  | "ask"
  | "plan"
  | "files"
  | "write"
  | "task"
  | "command"
  | "tool"

export interface Work {
  kind: WorkKind
  doodle: DoodleName
  /** What it is doing and what it did, up to the thing acted on: "Listening to", "Listened to". */
  doing: string
  done: string
  /** The thing acted on, when naming it helps: a file, a scene, a search. */
  subject: string | null
  /** Set when the subject is one of the project's media files. */
  media: MediaKind | null
  /** The same said without the subject, for when it has only just been named: "Found the pauses". */
  bare?: { doing: string; done: string }
}

/** What the project holds, as far as naming things goes. */
export interface Surroundings {
  projectPath: string
  media: { name: string; kind: MediaKind }[]
}

type ToolItem = Extract<ThreadItem, { kind: "tool" }>
type ThinkingItem = Extract<ThreadItem, { kind: "thinking" }>

export interface Step {
  id: string
  work: Work
  /** The calls this step is made of, in order. More than one when the same work was done several times running. */
  items: (ToolItem | ThinkingItem)[]
  running: boolean
  /** True when every call in the step failed or was refused. */
  failed: boolean
}

export type Group =
  | { type: "item"; id: string; item: ThreadItem }
  | { type: "activity"; id: string; items: (ToolItem | ThinkingItem)[] }

const text = (value: unknown): string => (typeof value === "string" ? value : "")

const DOODLE: Record<WorkKind, DoodleName> = {
  think: "spiral",
  listen: "sound",
  pauses: "pause",
  levels: "sound",
  cuts: "scissors",
  look: "eye",
  measure: "clip",
  media: "folder",
  timeline: "timeline",
  edit: "scissors",
  captions: "captions",
  scene: "frames",
  check: "check",
  render: "clapper",
  make: "spark",
  guide: "book",
  playhead: "playhead",
  select: "pointer",
  web: "globe",
  ask: "question",
  plan: "list",
  files: "page",
  write: "pencil",
  task: "star",
  command: "prompt",
  tool: "prompt",
}

function work(kind: WorkKind, doing: string, done: string, subject: string | null = null, media: MediaKind | null = null): Work {
  return { kind, doodle: DOODLE[kind], doing, done, subject: subject || null, media }
}

const THROUGH_THE_PROJECT: Work = {
  ...work("files", "Looking through the project", "Looked through the project"),
  doodle: "folder",
}

/** Reading the composition: the edit is the timeline, so that is what is drawn for it. */
const OVER_THE_EDIT: Work = { ...work("files", "Looking over the edit", "Looked over the edit"), doodle: "timeline" }

/** A step's line of text: the verb for now or for afterwards, then what it was about. */
export function label(step: Work, tense: "doing" | "done"): string {
  return step.subject ? `${step[tense]} ${step.subject}` : step[tense]
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * The project media a piece of text is about: a file named outright, or failing
 * that one whose name without its ending appears (the agent's working copies
 * are usually called after the file they came from).
 */
function mediaIn(source: string, around: Surroundings): { name: string; kind: MediaKind }[] {
  const named = around.media.filter((file) => source.includes(file.name))
  if (named.length > 0) return named
  return around.media.filter((file) => {
    const stem = file.name.replace(/\.[^.]+$/, "")
    // A short name would turn up by accident inside other words.
    return stem.length >= 4 && new RegExp(`(^|[^A-Za-z0-9])${escape(stem)}([^A-Za-z0-9]|$)`).test(source)
  })
}

/** Fills in what a piece of work was about from the media its command names. */
function about(source: string, around: Surroundings, one: (name: string, kind: MediaKind) => Work, none: Work): Work {
  const found = mediaIn(source, around)
  const bare = { doing: none.doing, done: none.done }
  if (found.length === 1) return { ...one(found[0]!.name, found[0]!.kind), bare }
  if (found.length > 1) return { ...one(`${found.length} files`, found[0]!.kind), media: null }
  return none
}

/** "captions-style" to "captions style". */
function plain(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim()
}

function basename(path: string): string {
  return path.split("/").pop() ?? path
}

const READ_ONLY = /^(ls|find|tree|cat|head|tail|wc|grep|rg|stat|file|du|pwd|which|sed\s+-n|awk|sort|uniq|jq|diff|test|\[)(\s|$)/
const SETUP = /^(cd|export|set|echo|printf|true|mkdir|[A-Za-z_][A-Za-z0-9_]*=)(\s|=|$)/

/** A command without the places it throws its chatter away to, which are not writing. */
function quiet(command: string): string {
  return command.replace(/\d?>\s*\/dev\/null|2>&1|2>\s*\S+/g, "")
}

/** True when a command only looks: every part of it reads, lists or counts. */
function onlyLooks(command: string): boolean {
  const clean = quiet(command)
  if (/<<|>\s*[^&\s|]/.test(clean)) return false
  const parts = clean
    .split(/&&|\|\||[;|\n]/)
    .map((part) => part.trim())
    .filter((part) => part && !SETUP.test(part))
  return parts.length > 0 && parts.every((part) => READ_ONLY.test(part))
}

/** The page a command writes to, when it writes to one of the pages that make up the video. */
function written(command: string): string | null {
  const clean = quiet(command)
  const redirected = clean.match(/>>?\s*["']?([\w./-]*\.html)\b/)
  if (redirected) return redirected[1]!
  const moved = clean.match(/\b(?:cp|mv)\b[^\n;&|]*\s["']?([\w./-]*\.html)["']?\s*(?:$|[;&|\n])/)
  if (moved) return moved[1]!
  // A script that opens a file to write, or edits one in place: the page is whichever it names.
  if (!/sed\s+-[a-zA-Z]*i|perl\s+-[a-zA-Z]*i|open\([^)]*,\s*['"][wa]|write_text|writeFile|\btee\b|\.write\(/.test(clean)) {
    return null
  }
  const files = clean.match(/[\w./-]*\.html\b/g)
  if (!files) return null
  // The composition itself matters most; after it, whichever file comes first.
  return files.find((file) => basename(file) === "index.html") ?? files[0]!
}

/** A file of the video by the work that writing it is. */
function writing(path: string, tool: "write" | "edit" = "write"): Work | null {
  const name = basename(path)
  if (!/\.html?$/i.test(name)) return null
  if (name === "index.html") return work("edit", "Changing the edit", "Changed the edit")
  if (/caption|subtitle/i.test(name)) return work("captions", "Writing the captions", "Wrote the captions")
  return tool === "write"
    ? work("scene", "Building", "Built", plain(name))
    : work("scene", "Reworking", "Reworked", plain(name))
}

function command(input: Record<string, unknown>, around: Surroundings): Work {
  const source = text(input.command)
  const said = text(input.description).trim()

  // Changing the video outranks whatever else the same command does along the way.
  const target = written(source)
  const change = target ? writing(target, /sed\s+-[a-zA-Z]*i|perl\s+-[a-zA-Z]*i/.test(source) ? "edit" : "write") : null
  if (change) return change

  if (/\btranscribe\b|\bwhisper\b/.test(source)) {
    return about(
      source,
      around,
      (name, kind) => work("listen", "Listening to", "Listened to", name, kind),
      work("listen", "Listening to what's said", "Listened to what's said")
    )
  }
  if (/silencedetect/.test(source)) {
    return about(
      source,
      around,
      (name, kind) => work("pauses", "Finding the pauses in", "Found the pauses in", name, kind),
      work("pauses", "Finding the pauses", "Found the pauses")
    )
  }
  if (/astats|volumedetect|ebur128|loudnorm|showwavespic/.test(source)) {
    return about(
      source,
      around,
      (name, kind) => work("levels", "Checking the sound of", "Checked the sound of", name, kind),
      work("levels", "Checking the sound", "Checked the sound")
    )
  }
  if (/\bscdet\b|gt\(scene|scenedetect/.test(source)) {
    return about(
      source,
      around,
      (name, kind) => work("cuts", "Finding the cuts in", "Found the cuts in", name, kind),
      work("cuts", "Finding the cuts", "Found the cuts")
    )
  }
  if (/hyperframes\s+(snapshot|screenshot|capture)\b/.test(source)) {
    return work("look", "Checking how it looks", "Checked how it looks")
  }
  if (/hyperframes\s+(lint|validate|check|doctor)\b/.test(source)) {
    return work("check", "Checking the edit for mistakes", "Checked the edit for mistakes")
  }
  if (/hyperframes\s+(render|export)\b/.test(source)) {
    return work("render", "Rendering the video", "Rendered the video")
  }
  if (/hyperframes\s+timeline\b/.test(source)) {
    return work("timeline", "Looking at the timeline", "Looked at the timeline")
  }
  if (/\bffmpeg\b/.test(source)) {
    if (/-frames:v|-vframes|\.(jpe?g|png|webp)\b|\btile=|\bthumbnail\b/.test(source)) {
      return about(
        source,
        around,
        (name, kind) => work("look", "Looking at frames from", "Looked at frames from", name, kind),
        work("look", "Looking at frames", "Looked at frames")
      )
    }
    if (said) return work("make", said, said)
    if (/\.(wav|mp3|m4a|flac|aac|ogg)\b/.test(source) && /-vn\b|-map\s+0:a/.test(source)) {
      return about(
        source,
        around,
        (name, kind) => work("make", "Taking the sound from", "Took the sound from", name, kind),
        work("make", "Taking the sound out", "Took the sound out")
      )
    }
    return about(
      source,
      around,
      (name, kind) => work("make", "Making a new copy of", "Made a new copy of", name, kind),
      work("make", "Preparing media", "Prepared media")
    )
  }
  if (/\b(ffprobe|mediainfo|exiftool)\b/.test(source)) {
    return about(
      source,
      around,
      (name, kind) => work("measure", "Looking over", "Looked over", name, kind),
      work("measure", "Looking over the media", "Looked over the media")
    )
  }
  if (/agent-plugin\/|\/skills\/|SKILL\.md|references\//.test(source) && onlyLooks(source)) {
    const file = source.match(/([\w-]+)\.md\b/)?.[1]
    return file && file !== "SKILL"
      ? work("guide", "Reading up on", "Read up on", plain(file))
      : work("guide", "Reading the guide", "Read the guide")
  }
  if (said) return work("command", said, said)
  if (/\b(curl|wget)\b/.test(source)) return work("web", "Fetching from the web", "Fetched from the web")
  if (onlyLooks(source)) {
    if (/index\.html/.test(source)) return OVER_THE_EDIT
    return THROUGH_THE_PROJECT
  }
  return work("command", "Running a command", "Ran a command")
}

function reading(path: string, around: Surroundings): Work | null {
  const name = basename(path)
  if (/\/agent-plugin\/|\/skills\//.test(path)) {
    return name === "SKILL.md"
      ? work("guide", "Reading the guide", "Read the guide")
      : work("guide", "Reading up on", "Read up on", plain(name))
  }
  if (/\.(png|jpe?g|gif|webp|heic|avif|bmp|tiff?)$/i.test(name)) {
    const own = around.media.find((file) => file.name === name)
    if (own) return work("look", "Looking at", "Looked at", own.name, own.kind)
    return about(
      name,
      around,
      (from, kind) => work("look", "Looking at frames from", "Looked at frames from", from, kind),
      work("look", "Looking at frames", "Looked at frames")
    )
  }
  if (/transcript|\.(srt|vtt)$/i.test(name)) return work("listen", "Reading what's said", "Read what's said")
  if (name === "index.html") return OVER_THE_EDIT
  return null
}

/** One tool call as the work it is. */
export function describe(item: ToolItem, around: Surroundings): Work {
  const input = item.input
  const path = text(input.file_path) || text(input.path) || text(input.notebook_path)
  const summary = summarizeTool(item.name, input, around.projectPath)
  switch (item.name) {
    case "Bash":
      return command(input, around)
    case "BashOutput":
      return work("command", "Waiting on a command", "Waited on a command")
    case "KillShell":
      return work("command", "Stopping a command", "Stopped a command")
    case "Read":
      return reading(path, around) ?? work("files", "Reading", "Read", summary.target)
    case "Write":
      return writing(path) ?? work("write", "Writing", "Wrote", summary.target)
    case "Edit":
    case "MultiEdit":
      return writing(path, "edit") ?? work("write", "Editing", "Edited", summary.target)
    case "Glob":
    case "Grep":
      return THROUGH_THE_PROJECT
    case "Skill":
      return work("guide", summary.doing, summary.done, summary.target)
    case "TodoWrite":
      return work("plan", "Planning the work", "Planned the work")
    case "TaskCreate":
    case "TaskUpdate":
    case "TaskList":
      return work("plan", summary.doing, summary.done)
    case "WebFetch":
      return work("web", "Reading", "Read", summary.target.split("/")[0])
    case "WebSearch":
      return work("web", summary.doing, summary.done, summary.target)
    case "Task":
    case "Agent":
      return work("task", summary.doing, summary.done, summary.target)
    case "AskUserQuestion":
      return work("ask", "Asking you a question", "Asked you a question")
    case "mcp__chop__get_editor_state":
      return work("timeline", summary.doing, summary.done)
    case "mcp__chop__list_media":
      return work("media", summary.doing, summary.done)
    case "mcp__chop__seek":
      return work("playhead", summary.doing, summary.done, summary.target)
    case "mcp__chop__select_clips":
      return work("select", summary.doing, summary.done, summary.target)
  }
  return work("tool", summary.doing, summary.done, summary.target)
}

/** The first thing a thought says, short enough for one line. */
export function gist(thought: string, limit = 140): string {
  const flat = thought
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
  const end = flat.search(/[.!?](\s|$)/)
  const first = end > 12 ? flat.slice(0, end + 1) : flat
  return first.length > limit ? `${first.slice(0, limit - 1).trimEnd()}…` : first
}

/**
 * Splits a thread into what is said and what is done: each run of thinking
 * and tool calls becomes one block of activity, and everything else stays as
 * it is.
 */
export function group(items: ThreadItem[]): Group[] {
  const groups: Group[] = []
  for (const item of items) {
    if (item.kind === "thinking" || item.kind === "tool") {
      const last = groups[groups.length - 1]
      if (last?.type === "activity") last.items.push(item)
      // Named after its first call, so the block stays the same block as it grows.
      else groups.push({ type: "activity", id: `activity-${item.id}`, items: [item] })
    } else {
      groups.push({ type: "item", id: item.id, item })
    }
  }
  return groups
}

/**
 * A block's steps. The same work done several times running (five frames
 * looked at, three files read) is one step; a thought with nothing in it is
 * left out.
 */
export function steps(items: (ToolItem | ThinkingItem)[], around: Surroundings): Step[] {
  const out: Step[] = []
  for (const item of items) {
    if (item.kind === "thinking") {
      const said = gist(item.text)
      if (!said && !item.streaming) continue
      out.push({
        id: item.id,
        work: work("think", said || "Thinking", said || "Thought it through"),
        items: [item],
        running: item.streaming,
        failed: false,
      })
      continue
    }
    const what = describe(item, around)
    const running = item.status === "running"
    // A command that only ended on a non-zero status (a grep with no match) did its work.
    const failed =
      (item.status === "error" && exitCode(item.name, item.result) === null) || item.status === "denied"
    const last = out[out.length - 1]
    if (last && last.work.kind !== "think" && same(last.work, what)) {
      last.items.push(item)
      last.running = last.running || running
      last.failed = last.failed && failed
      continue
    }
    out.push({ id: item.id, work: what, items: [item], running, failed })
  }
  return out
}

function same(a: Work, b: Work): boolean {
  return a.kind === b.kind && a.done === b.done && a.subject === b.subject
}

/** Which work says most about what a block was for, most telling first. */
const WEIGHT: WorkKind[] = [
  "edit",
  "captions",
  "scene",
  "render",
  "make",
  "cuts",
  "pauses",
  "listen",
  "levels",
  "look",
  "check",
  "write",
  "task",
  "web",
  "measure",
  "playhead",
  "select",
  "ask",
  "timeline",
  "media",
  "guide",
  "plan",
  "command",
  "tool",
  "files",
]

/**
 * The few steps that sum a block up, in the order they happened: at most
 * `limit` different pieces of work, chosen for how much they say.
 */
export function highlights(all: Step[], limit = 3): Step[] {
  const different: Step[] = []
  for (const step of all) {
    if (step.work.kind === "think" || step.failed) continue
    if (!different.some((other) => same(other.work, step.work))) different.push(step)
  }
  const chosen = [...different]
    .sort((a, b) => WEIGHT.indexOf(a.work.kind) - WEIGHT.indexOf(b.work.kind))
    .slice(0, limit)
  return different.filter((step) => chosen.includes(step))
}

/** "Listened to take.mov, found the pauses and changed the edit". */
export function sentence(all: Step[], limit = 3): string {
  let subject: string | null = null
  const parts = highlights(all, limit).map((step) => {
    // Something just named is "it" the second time.
    const again = step.work.media !== null && step.work.subject === subject
    subject = step.work.subject
    return again ? (step.work.bare?.done ?? `${step.work.done} it`) : label(step.work, "done")
  })
  if (parts.length === 0) return all.some((step) => step.failed) ? "Tried something that didn't work" : "Thought it through"
  const lowered = parts.map((part, index) => (index === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1)))
  if (lowered.length === 1) return lowered[0]!
  return `${lowered.slice(0, -1).join(", ")} and ${lowered[lowered.length - 1]}`
}

/** The step to show while the block is being worked on: what is running, else the last thing done. */
export function current(all: Step[]): Step | null {
  for (let i = all.length - 1; i >= 0; i--) if (all[i]!.running) return all[i]!
  return null
}

/** The latest thing Chop said to itself, for the line under what it is doing. */
export function latestThought(items: (ToolItem | ThinkingItem)[]): string {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!
    if (item.kind === "thinking" && item.text.trim()) return gist(item.text, 220)
  }
  return ""
}

/** A number that stays the same for a step, to pick how its doodle is drawn. */
export function seedFor(id: string): number {
  return (hash(id) % 5) + 1
}
