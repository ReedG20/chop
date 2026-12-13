import type { ChopApi } from "@shared/ipc"

/** The bridge the preload script exposes. Everything the UI asks of the app goes through it. */
export const api: ChopApi = window.chop

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  return typeof error === "string" ? error : "Something went wrong."
}
