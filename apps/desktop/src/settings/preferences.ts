import type { DownloadItem } from "../library"

export type Shortcut = {
  id: string
  label: string
  keys: string
  standard: string
  playback: boolean
}
// What the workspace publishes, plus what the window adds.
export type Preferences = {
  storage: {
    days: string
    message: string
    pending: string
    items: DownloadItem[]
  }
  theme: string
  provider: string
  permissions: string
  model: string
  root: string
  folderError: string
  choices: string[]
  older: string[]
  labels: Record<string, string>
  shareExports: boolean
  shortcuts: Shortcut[]
  tools: Record<string, boolean>
  reasoning: {
    automatic: string
    defaultModel: string
    defaultEffort: string
    effort: string
    options: string[]
  }
  version: string
  revision: number
}

declare global {
  interface Window {
    settings: {
      state(): Promise<Preferences | null>
      onState(callback: (state: Preferences) => void): void
      ready(): void
      send(key: string, value: string): void
      source(): void
      close(): void
    }
  }
}

export const send = (key: string, value = "") =>
  window.settings.send(key, value)
