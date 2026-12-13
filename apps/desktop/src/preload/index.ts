import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron"

import {
  EVENT_CHANNELS,
  REQUEST_CHANNELS,
  type ChopApi,
  type EventChannel,
  type Reply,
  type RequestChannel,
} from "@shared/ipc"

const requests = new Set<string>(REQUEST_CHANNELS)
const events = new Set<string>(EVENT_CHANNELS)

const api: ChopApi = {
  async invoke(channel: RequestChannel, ...args: unknown[]) {
    if (!requests.has(channel)) throw new Error(`Unknown request: ${channel}`)
    const reply = (await ipcRenderer.invoke(channel, ...args)) as Reply<never>
    if (!reply.ok) throw new Error(reply.error)
    return reply.value
  },
  on(channel: EventChannel, listener: (payload: never) => void) {
    if (!events.has(channel)) throw new Error(`Unknown event: ${channel}`)
    const handler = (_event: IpcRendererEvent, payload: unknown): void => listener(payload as never)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  },
  pathForFile(file: File) {
    return webUtils.getPathForFile(file)
  },
} as ChopApi

contextBridge.exposeInMainWorld("chop", api)
