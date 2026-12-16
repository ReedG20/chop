import { useApp } from "@/store/app"
import { useChat } from "@/store/chat"
import { useView } from "@/store/view"

/**
 * Where the project's media is to be found. A project that has only just been
 * started (nothing said, nothing on the timeline, the editor closed) lays it
 * out under the message box, because bringing footage in is the likely first
 * move. After that it lives behind the Media button by the project's name.
 * It is never in both places.
 */
export function mediaIsUnderMessage(): boolean {
  const { thread, loading } = useChat.getState()
  const clips = useApp.getState().project?.composition.clips.length ?? 0
  return fresh(loading, thread?.items.length ?? 0, thread?.status ?? "idle", clips, useView.getState().editing)
}

function fresh(loading: boolean, said: number, status: string, clips: number, editing: boolean): boolean {
  return !loading && said === 0 && status === "idle" && clips === 0 && !editing
}

export function useMediaUnderMessage(): boolean {
  const loading = useChat((state) => state.loading)
  const said = useChat((state) => state.thread?.items.length ?? 0)
  const status = useChat((state) => state.thread?.status ?? "idle")
  const clips = useApp((state) => state.project?.composition.clips.length ?? 0)
  const editing = useView((state) => state.editing)
  return fresh(loading, said, status, clips, editing)
}
