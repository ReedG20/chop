/**
 * A dot screen: a strict square grid of round dots, where how strong the
 * picture is at a dot is how large the dot is drawn. Where there is nothing
 * the paper is left empty; where it is strongest the dots swell past their
 * neighbours and close up. The koi behind an empty chat are printed this way.
 */

/**
 * The radius of the largest dot, as a share of the pitch. Dots touch at 0.5
 * and leave no paper between them at 0.707, so the brightest parts of a
 * picture are solid and the tones just under them are a mesh with pinholes.
 */
export const DOT_FULL = 0.74

/** A dot smaller than this share of the pitch is a speck of noise, and is left out. */
export const DOT_LEAST = 0.05

/**
 * How large a dot of this brightness (0 to 1) is. The radius follows the
 * brightness, not the area, which keeps the middle tones open: separate dots
 * on paper, as in a coarse newspaper screen.
 */
export function dotRadius(brightness: number, pitch: number): number {
  const share = Math.max(0, Math.min(1, brightness)) * DOT_FULL
  return share < DOT_LEAST ? 0 : share * pitch
}

/** A pitch near the one asked for that is a whole number of device pixels, so every dot lands on the pixels alike. */
export function snapPitch(pitch: number, pixelRatio: number): number {
  const ratio = pixelRatio > 0 ? pixelRatio : 1
  return Math.max(1, Math.round(pitch * ratio)) / ratio
}

export interface DotGrid {
  cols: number
  rows: number
  /** Where the first cell begins. A dot sits in the middle of its cell. */
  left: number
  top: number
}

/** The largest grid of whole cells that fits a box, centred in it. */
export function dotGrid(width: number, height: number, pitch: number): DotGrid {
  const cols = Math.max(0, Math.floor(width / pitch + 1e-6))
  const rows = Math.max(0, Math.floor(height / pitch + 1e-6))
  return { cols, rows, left: (width - cols * pitch) / 2, top: (height - rows * pitch) / 2 }
}

/**
 * Draws a grid of tone as a dot screen: one round dot per cell, as large as
 * that cell is strong, all in the context's fill colour and as one path.
 * `levels` holds a tone from 0 to 1 for each dot, row by row.
 *
 * Give it a pitch that is a whole number of the canvas's pixels (`snapPitch`)
 * and every dot of a size is drawn alike, with no shimmer between neighbours.
 * Nothing is cleared first; that is the caller's business.
 */
export function drawDots(
  context: CanvasRenderingContext2D,
  levels: ArrayLike<number>,
  cols: number,
  rows: number,
  {
    pitch,
    left,
    top,
    gain,
  }: {
    pitch: number
    left: number
    top: number
    /** Every dot's size is multiplied by this: under 1 keeps the strongest dots from closing up. */
    gain: number
  }
): void {
  context.beginPath()
  for (let row = 0; row < rows; row++) {
    const y = top + (row + 0.5) * pitch
    for (let col = 0; col < cols; col++) {
      const radius = dotRadius(levels[row * cols + col] ?? 0, pitch) * gain
      if (radius <= 0) continue
      const x = left + (col + 0.5) * pitch
      context.moveTo(x + radius, y)
      context.arc(x, y, radius, 0, Math.PI * 2)
    }
  }
  context.fill()
}
