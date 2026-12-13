import type { ChopApi } from "@shared/ipc"

declare global {
  interface Window {
    chop: ChopApi
  }
}

export {}
