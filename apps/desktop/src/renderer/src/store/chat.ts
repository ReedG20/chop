import { create } from "zustand"

import type {
  Attachment,
  RequestResponse,
  ThreadEvent,
  ThreadState,
  ThreadSummary,
} from "@shared/types"

import { api, errorText } from "@/lib/api"

import { attempt, useApp } from "./app"
import { useEditor } from "./editor"

interface ChatState {
  thread: ThreadState | null
  threads: ThreadSummary[]
  /** True until the first thread for this project has loaded. */
  loading: boolean
  /** What is typed in the message box, kept here so it survives switching panels. */
  draft: string
  /** Files waiting to go with the next message. */
  attachments: Attachment[]
  /** How many files are still being copied in. */
  attaching: number
  /** Bumped to ask the message box to take focus. */
  focusRequest: number

  load: () => Promise<void>
  open: (id: string) => Promise<void>
  newThread: () => Promise<void>
  remove: (id: string) => Promise<void>
  refreshThreads: () => Promise<void>
  send: (text: string, attachments?: Attachment[]) => Promise<boolean>
  /** Attaches files to the message being written. Some come by path, some (a pasted screenshot) as data. */
  attach: (files: File[]) => Promise<void>
  detach: (path: string) => void
  setAttachments: (attachments: Attachment[]) => void
  /** Writes a name into the message being written and hands the box the caret. */
  mention: (name: string) => void
  stop: () => void
  respond: (requestId: string, response: RequestResponse) => void
  setDraft: (draft: string) => void
  focus: () => void
  apply: (event: ThreadEvent) => void
  reset: () => void
}

export function editorContext() {
  const { playhead, selection, playing } = useEditor.getState()
  const clips = useApp.getState().project?.composition.clips ?? []
  const editable = new Set(clips.filter((clip) => clip.editable).map((clip) => clip.key))
  return { playhead, playing, selection: selection.filter((key) => editable.has(key)) }
}

export const useChat = create<ChatState>()((set, get) => ({
  thread: null,
  threads: [],
  loading: true,
  draft: "",
  attachments: [],
  attaching: 0,
  focusRequest: 0,

  async load() {
    set({ loading: true })
    const thread = await attempt(api.invoke("agent:open"), "Couldn't open the chat.")
    set({ thread: thread ?? null, loading: false })
    void get().refreshThreads()
  },

  async open(id) {
    if (get().thread?.id === id) return
    const thread = await attempt(api.invoke("agent:open", id), "Couldn't open that chat.")
    if (thread) set({ thread })
  },

  async newThread() {
    const current = get().thread
    // An untouched chat is already a new chat.
    if (current && current.items.length === 0 && current.status === "idle") return get().focus()
    const thread = await attempt(api.invoke("agent:open", "new"), "Couldn't start a new chat.")
    if (thread) set({ thread })
    void get().refreshThreads()
    get().focus()
  },

  async remove(id) {
    const threads = await attempt(api.invoke("agent:delete", id), "Couldn't delete that chat.")
    if (!threads) return
    set({ threads })
    if (get().thread?.id === id) await get().load()
  },

  async refreshThreads() {
    const threads = await api.invoke("agent:threads").catch(() => null)
    if (threads) set({ threads })
  },

  async send(text, attachments = []) {
    const thread = get().thread
    const trimmed = text.trim()
    if (!thread || (!trimmed && attachments.length === 0)) return false
    try {
      await api.invoke("agent:send", { threadId: thread.id, text: trimmed, context: editorContext(), attachments })
      return true
    } catch (error) {
      useApp.getState().toast(`Couldn't send that. ${errorText(error)}`, { kind: "error" })
      return false
    }
  },

  async attach(files) {
    if (files.length === 0) return
    set({ attaching: get().attaching + files.length })
    try {
      const paths: string[] = []
      const loose: { name: string; data: ArrayBuffer }[] = []
      for (const file of files) {
        const path = api.pathForFile(file)
        if (path) paths.push(path)
        else loose.push({ name: file.name, data: await file.arrayBuffer() })
      }
      const result = await api.invoke("agent:attach", { paths, files: loose })
      set({ attachments: [...get().attachments, ...result.attachments] })
      if (result.skipped.length > 0) {
        useApp
          .getState()
          .toast(
            result.skipped.length === 1
              ? `Couldn't attach ${result.skipped[0]}. Folders can't be attached.`
              : `Couldn't attach ${result.skipped.length} of those. Folders can't be attached.`,
            { kind: "error" }
          )
      }
    } catch (error) {
      useApp.getState().toast(`Couldn't attach that. ${errorText(error)}`, { kind: "error" })
    } finally {
      set({ attaching: Math.max(0, get().attaching - files.length) })
    }
  },

  detach(path) {
    set({ attachments: get().attachments.filter((file) => file.path !== path) })
    void api.invoke("agent:detach", path).catch(() => {})
  },

  setAttachments: (attachments) => set({ attachments }),

  mention(name) {
    const draft = get().draft
    const lead = draft.length > 0 && !/\s$/.test(draft) ? " " : ""
    set({ draft: `${draft}${lead}${name} ` })
    get().focus()
  },

  stop() {
    const thread = get().thread
    if (thread) void attempt(api.invoke("agent:stop", thread.id))
  },

  respond(requestId, response) {
    const thread = get().thread
    if (!thread) return
    void attempt(api.invoke("agent:respond", { threadId: thread.id, requestId, response }))
  },

  setDraft: (draft) => set({ draft }),
  focus: () => set({ focusRequest: get().focusRequest + 1 }),

  apply(event) {
    const thread = get().thread
    if (event.type === "snapshot") {
      if (!thread || thread.id === event.thread.id) set({ thread: event.thread })
      return
    }
    if (!thread || thread.id !== event.threadId) return
    if (event.type === "item") {
      const index = thread.items.findIndex((item) => item.id === event.item.id)
      const items =
        index === -1
          ? [...thread.items, event.item]
          : thread.items.map((item, i) => (i === index ? event.item : item))
      set({ thread: { ...thread, items } })
    } else if (event.type === "delta") {
      const items = thread.items.map((item) =>
        item.id === event.itemId && (item.kind === "assistant" || item.kind === "thinking")
          ? { ...item, text: item.text + event.text }
          : item
      )
      set({ thread: { ...thread, items } })
    } else if (event.type === "unsent") {
      // What a stop left unsent goes back into the message box, ahead of
      // anything typed since, so it can be sent again or changed.
      const { draft, attachments } = get()
      const text = [...event.messages.map((message) => message.text), draft]
        .filter((part) => part.trim())
        .join("\n\n")
      const returned = event.messages.flatMap((message) => message.attachments ?? [])
      const known = new Set(attachments.map((file) => file.path))
      set({
        draft: text,
        attachments: [...returned.filter((file) => !known.has(file.path)), ...attachments],
      })
    } else {
      const finished = thread.status !== "idle" && event.status === "idle"
      set({
        thread: {
          ...thread,
          status: event.status,
          activity: event.activity,
          requests: event.requests,
          title: event.title,
          queued: event.queued,
        },
      })
      if (finished || event.title !== thread.title) void get().refreshThreads()
    }
  },

  reset: () => set({ thread: null, threads: [], loading: true, draft: "", attachments: [], attaching: 0 }),
}))
