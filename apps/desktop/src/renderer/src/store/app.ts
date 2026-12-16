import { create } from "zustand"

import type {
  AppSettings,
  ProjectState,
  RecentProject,
  RenderState,
  Toolchain,
} from "@shared/types"

import { api, errorText } from "@/lib/api"

export type DialogName = "new-project" | "settings" | "export"

export interface Toast {
  id: number
  kind: "info" | "error"
  text: string
  action?: { label: string; run: () => void }
}

interface AppState {
  ready: boolean
  /** Set when the app could not start at all. */
  fatal: string | null
  version: string
  testing: boolean
  settings: AppSettings
  toolchain: Toolchain
  recents: RecentProject[]
  project: ProjectState | null
  render: RenderState
  dialog: DialogName | null
  toasts: Toast[]

  openDialog: (dialog: DialogName | null) => void
  toast: (text: string, options?: { kind?: Toast["kind"]; action?: Toast["action"] }) => void
  dismissToast: (id: number) => void
  setSettings: (patch: Partial<AppSettings>) => Promise<void>
  checkToolchain: () => Promise<void>
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  paper: true,
  koi: true,
  model: null,
  effort: null,
  permission: "edit",
  claudePath: null,
  projectsDir: "",
  snapping: true,
}

let nextToast = 1

export const useApp = create<AppState>()((set, get) => ({
  ready: false,
  fatal: null,
  version: "",
  testing: false,
  settings: DEFAULT_SETTINGS,
  toolchain: {
    claude: { state: "checking" },
    ffmpeg: { found: false, path: null, version: null },
    ffprobe: { found: false, path: null, version: null },
  },
  recents: [],
  project: null,
  render: { status: "idle" },
  dialog: null,
  toasts: [],

  openDialog: (dialog) => set({ dialog }),

  toast(text, options = {}) {
    const id = nextToast++
    const toast: Toast = { id, kind: options.kind ?? "info", text, action: options.action }
    // The newest three are enough; older ones have been read or never will be.
    set({ toasts: [...get().toasts.slice(-2), toast] })
    window.setTimeout(() => get().dismissToast(id), toast.kind === "error" ? 9000 : 5000)
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),

  async setSettings(patch) {
    const before = get().settings
    set({ settings: { ...before, ...patch } })
    try {
      set({ settings: await api.invoke("app:set-settings", patch) })
    } catch (error) {
      set({ settings: before })
      get().toast(`Couldn't save that setting. ${errorText(error)}`, { kind: "error" })
    }
  },

  async checkToolchain() {
    set({ toolchain: { ...get().toolchain, claude: { state: "checking" } } })
    try {
      set({ toolchain: await api.invoke("app:check-toolchain") })
    } catch (error) {
      get().toast(errorText(error), { kind: "error" })
    }
  },
}))

/** Reports a failed request as a toast and resolves to undefined instead of throwing. */
export async function attempt<T>(promise: Promise<T>, what?: string): Promise<T | undefined> {
  try {
    return await promise
  } catch (error) {
    const text = errorText(error)
    useApp.getState().toast(what ? `${what} ${text}` : text, { kind: "error" })
    return undefined
  }
}
