/** `1:03.50`: minutes, seconds and hundredths, the way clips are timed in the file. */
export function timecode(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const hundredths = Math.round(safe * 100)
  const minutes = Math.floor(hundredths / 6000)
  const rest = hundredths - minutes * 6000
  const whole = Math.floor(rest / 100)
  const fraction = rest - whole * 100
  return `${minutes}:${String(whole).padStart(2, "0")}.${String(fraction).padStart(2, "0")}`
}

/** A length for people: `4.2s`, `1:23`, `1:02:03`. */
export function duration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return ""
  if (seconds < 60) return `${trimNumber(seconds, seconds < 10 ? 1 : 0)}s`
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = String(total % 60).padStart(2, "0")
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`
}

/** Fixed decimals without trailing zeros: `3`, `3.2`, `3.25`. */
export function trimNumber(value: number, decimals = 2): string {
  return String(Number(value.toFixed(decimals)))
}

export function rulerLabel(seconds: number, step: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds - minutes * 60
  if (step < 1) return `${minutes}:${rest.toFixed(step < 0.1 ? 2 : 1).padStart(step < 0.1 ? 5 : 4, "0")}`
  return `${minutes}:${String(Math.round(rest)).padStart(2, "0")}`
}

const STEPS = [1 / 30, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600]

/** The smallest ruler step whose labels sit at least `minPixels` apart. */
export function rulerStep(pxPerSecond: number, minPixels = 72): number {
  for (const step of STEPS) if (step * pxPerSecond >= minPixels) return step
  return STEPS[STEPS.length - 1]!
}

export function relativeTime(at: number, now = Date.now()): string {
  const seconds = Math.max(0, (now - at) / 1000)
  if (seconds < 60) return "Just now"
  const minutes = seconds / 60
  if (minutes < 60) return `${Math.floor(minutes)} min ago`
  const hours = minutes / 60
  if (hours < 24) return `${Math.floor(hours)} hr ago`
  const days = hours / 24
  if (days < 2) return "Yesterday"
  if (days < 7) return `${Math.floor(days)} days ago`
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 ** 3) return `${trimNumber(bytes / 1024 ** 2, 1)} MB`
  return `${trimNumber(bytes / 1024 ** 3, 2)} GB`
}
