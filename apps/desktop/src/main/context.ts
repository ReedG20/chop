import type { Toolchain } from "@shared/types"

import type { PreviewServer } from "./previewServer"
import type { AppStore } from "./store"
import type { ChopWindow } from "./window"

/** What every part of the main process can reach. Built once in `index.ts`. */
export interface AppContext {
  store: AppStore
  server: PreviewServer
  testing: boolean
  toolchain(): Toolchain
  refreshToolchain(): Promise<Toolchain>
  windows(): ChopWindow[]
  windowFor(webContentsId: number): ChopWindow | undefined
  openWindow(projectDir?: string): ChopWindow
  recentsChanged(): void
  settingsChanged(): void
}
