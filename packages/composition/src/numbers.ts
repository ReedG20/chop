/** Tolerance for comparing times that have been through a round trip to text. */
export const EPSILON = 0.0005

/** Seconds as written into the file: millisecond precision, no trailing zeros. */
export function formatSeconds(value: number): string {
  if (!Number.isFinite(value)) return "0"
  const rounded = Math.round(value * 1000) / 1000
  // Avoids "-0" for tiny negatives that round away.
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

export function roundSeconds(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function parseNumber(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  const trimmed = raw.trim()
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(max, Math.max(min, value))
}

/** Snaps a time to the nearest frame boundary. */
export function quantize(seconds: number, fps: number): number {
  if (!(fps > 0)) return roundSeconds(seconds)
  return roundSeconds(Math.round(seconds * fps) / fps)
}
