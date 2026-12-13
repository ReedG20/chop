/**
 * The line to the preview frame. The preview is a HyperFrames page in an
 * iframe on another origin, so the only way to drive it is the runtime's
 * message bridge: `hf-parent` control messages in, `hf-preview` state out.
 */
export type SeekMode = "drag" | "commit"

let target: Window | null = null

function post(action: string, fields: Record<string, unknown> = {}): void {
  target?.postMessage({ source: "hf-parent", type: "control", action, ...fields }, "*")
}

export const transport = {
  attach(frame: Window | null): void {
    target = frame
  },
  attached(frame: Window | null): boolean {
    return target !== null && target === frame
  },
  seek(timeSeconds: number, seekMode: SeekMode = "commit"): void {
    post("seek", { timeSeconds, seekMode })
  },
  play(): void {
    post("play")
  },
  pause(): void {
    post("pause")
  },
  /**
   * Hands the preview Chop's clock: the composition time, and the instant it
   * was read, on a timebase both documents share. The preview runs on from
   * there by itself until told again. Null gives it its own clock back.
   */
  audioClock(time: number | null): void {
    if (time === null) post("audio-clock", { time: null })
    else post("audio-clock", { time, rate: 1, at: performance.timeOrigin + performance.now() })
  },
  setMuted(muted: boolean): void {
    post("set-muted", { muted })
  },
  setVolume(volume: number): void {
    post("set-volume", { volume })
  },
}

/** Sends one control message to a frame that is not the active one yet. */
export function postControl(frame: Window, action: string, fields: Record<string, unknown> = {}): void {
  frame.postMessage({ source: "hf-parent", type: "control", action, ...fields }, "*")
}
