#!/usr/bin/env python3
"""
Makes Chop's paper: a sheet of uncoated, slightly recycled stock, as two
tiles that repeat without a seam.

    python3 -I art-src/paper/paper.py            (from apps/desktop)
    python3 -I art-src/paper/paper.py --preview /tmp/paper.png --seed 7

Nothing is photographed. The sheet is built from three things measured off a
real one (a 1400 px scan of pale kraft paper used as a page background):

  grain   how strong its unevenness is at each scale, from broad cloudiness
          down to single pixels (GRAIN, below). Noise with that spectrum and
          random phases has the same texture and, being periodic, tiles.
  fibres  about 900 short dark hairs, most 4 to 14 px long and a little over
          a pixel wide, a few up to 50, lying in every direction and slightly
          curled; they are browner than the sheet.
  flecks  about a third as many pale ones, shorter and blunter.

It writes into src/renderer/src/assets/paper/:
  paper-day.webp    to be multiplied over a light fill: white except where
                    the sheet is darker than its lightest.
  paper-night.webp  to be screened over a dark fill: black except where the
                    sheet catches light. On dark stock the fibres are the
                    pale things, so this is the day sheet's relief turned over.

Lengths here are in the measured sheet's own pixels (units). The tile is UNITS
across and drawn at DENSITY pixels to a unit, so that a fibre has an edge and
not a smear on a screen with two pixels to the point. The app shows it a little
under its own size (`--paper-size`), which is finer than the scan was.
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

UNITS = 1280
DENSITY = 2
SIZE = UNITS * DENSITY
# (cycles per pixel, amplitude) of the measured sheet's unevenness, fibres taken out.
GRAIN = [
    (0.0016, 187), (0.0021, 132), (0.0029, 91), (0.004, 68), (0.0054, 50), (0.0074, 37),
    (0.0101, 27), (0.0138, 21.4), (0.0189, 18.4), (0.0258, 15.1), (0.0353, 12.4), (0.0482, 10.0),
    (0.0658, 8.4), (0.0899, 6.7), (0.1228, 5.3), (0.1678, 4.4), (0.2292, 3.6), (0.3131, 2.7), (0.4278, 1.8),
]
# The measured sheet: how far its grain strays from its mean, out of 255, and how bright it is.
GRAIN_STD = 3.2
SHEET = 215.0
FIBRES = round(1500 * (UNITS / 1400) ** 2)
FLECKS = round(520 * (UNITS / 1400) ** 2)
# Fibres are browner than the sheet: how much more of each channel they take away.
FIBRE_TINT = (1.0, 1.06, 1.22)
OVER = 2  # fibres are drawn this many times too large and averaged down


def grain(rng):
    """Noise with the sheet's own spectrum. An FFT's output wraps, so it tiles."""
    fy = np.fft.fftfreq(SIZE)[:, None] * DENSITY
    fx = np.fft.rfftfreq(SIZE)[None, :] * DENSITY
    r = np.hypot(fx, fy)
    freqs = np.array([f for f, _ in GRAIN])
    amps = np.array([a for _, a in GRAIN])
    # Below the broadest scale measured there is only the scan's own shading, which would show as a repeat.
    amp = np.exp(np.interp(np.log(np.maximum(r, 1e-9)), np.log(freqs), np.log(amps)))
    amp[r < freqs[0]] = 0
    # Past the finest scale the scan could hold, the same fall carries on.
    amp *= np.minimum(1, freqs[-1] / np.maximum(r, 1e-9)) ** 0.9
    # The finest grain is what a lossy file rubs away first, so it is put in a little strong.
    amp *= 1 + 0.45 * np.clip((r - 0.05) / 0.2, 0, 1)
    phase = rng.uniform(0, 2 * np.pi, amp.shape)
    field = np.fft.irfft2(amp * np.exp(1j * phase), s=(SIZE, SIZE))
    return field * (GRAIN_STD * 1.12 / field.std())


def strokes(rng, count, lengths, widths, depths, curl, soft=0.6):
    """A layer of hairs, 0 to 1, each as deep as its own draw says, wrapped at the edges."""
    big = SIZE * OVER
    layer = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(layer)
    for _ in range(count):
        length = lengths(rng) * DENSITY * OVER
        width = max(1, round(widths(rng) * DENSITY * OVER))
        depth = int(np.clip(depths(rng), 0, 1) * 255)
        x, y = rng.uniform(0, big, 2)
        heading = rng.uniform(0, 2 * np.pi)
        bend = rng.normal(0, curl) / max(length, 1)
        points = []
        steps = max(2, int(length / (1.5 * DENSITY * OVER)))
        for _ in range(steps + 1):
            points.append((x, y))
            x += np.cos(heading) * length / steps
            y += np.sin(heading) * length / steps
            heading += bend * length / steps + rng.normal(0, 0.035)
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        # Drawn again a tile away wherever it crosses an edge, so the tile has no seam.
        for ox in (0, -big if max(xs) >= big else big if min(xs) < 0 else None):
            for oy in (0, -big if max(ys) >= big else big if min(ys) < 0 else None):
                if ox is None or oy is None:
                    continue
                draw.line([(px + ox, py + oy) for px, py in points], fill=depth, width=width, joint="curve")
    # Fibres lie in the sheet, not on it: their edges are soft.
    small = layer.resize((SIZE, SIZE), Image.Resampling.BOX).filter(ImageFilter.GaussianBlur(soft))
    return np.asarray(small, dtype=np.float32) / 255


def sheet(seed):
    """How far each point of the sheet is from its mean brightness, out of 255, and where its fibres lie (0 to 1)."""
    rng = np.random.default_rng(seed)
    field = grain(rng)
    # Lengths: most are short, with a long tail. Depth: most are faint, a few are nearly black.
    fibres = strokes(
        rng, FIBRES,
        lengths=lambda r: float(np.clip(r.lognormal(np.log(9), 0.75), 2.5, 80)),
        widths=lambda r: r.uniform(0.8, 1.7),
        depths=lambda r: float(np.clip(r.lognormal(np.log(0.34), 0.5), 0.12, 1.0)),
        curl=0.75,
    )
    flecks = strokes(
        rng, FLECKS,
        lengths=lambda r: float(np.clip(r.lognormal(np.log(4), 0.6), 2, 22)),
        widths=lambda r: r.uniform(1.0, 2.3),
        depths=lambda r: float(np.clip(r.lognormal(np.log(0.42), 0.4), 0.15, 1.0)),
        curl=0.7,
    )
    return field, fibres, flecks


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=3)
    parser.add_argument("--out", default=os.path.join(here, "../../src/renderer/src/assets/paper"))
    parser.add_argument("--preview")
    parser.add_argument("--quality", type=int, default=86)
    args = parser.parse_args()
    field, fibres, flecks = sheet(args.seed)

    # Day: what to multiply a light fill by. A full-depth fibre takes 46 of 255 away; a fleck gives 34 back.
    dark = fibres * 46
    light = flecks * 34
    level = field + light  # everything that is not a fibre, as brightness about the mean
    # White is set a little above the mean, so the fill keeps nearly its own brightness; the brightest flecks clip.
    white = SHEET + 9
    day = np.empty((SIZE, SIZE, 3), dtype=np.float32)
    for channel, tint in enumerate(FIBRE_TINT):
        day[..., channel] = (SHEET + level - dark * tint) / white
    day = np.clip(day, 0, 1)

    # Night: what to screen over a dark fill. Dark stock is flatter; its fibres and flecks are what catch the light.
    night = np.clip((field * 0.55 + 4 + fibres * 34 + flecks * 30) / 255, 0, 1)
    night = np.repeat(night[..., None], 3, axis=2) * np.array([1.0, 0.97, 0.92], dtype=np.float32)

    os.makedirs(args.out, exist_ok=True)
    for name, pixels in (("paper-day", day), ("paper-night", night)):
        path = os.path.join(args.out, name + ".webp")
        Image.fromarray((pixels * 255 + 0.5).astype(np.uint8), "RGB").save(path, quality=args.quality, method=6)
        print(f"{name}: {os.path.getsize(path) / 1024:.0f} KB, mean {pixels.mean():.3f}")

    if args.preview:
        # Chop's desk and panel, by day and at night, with the tile laid twice across so a seam would show.
        tiles = []
        for fill, layer, mode in (((236, 234, 228), day, "multiply"), ((251, 250, 248), day, "multiply"),
                                  ((14, 14, 13), night, "screen"), ((27, 27, 26), night, "screen")):
            base = np.array(fill, dtype=np.float32) / 255
            crop = np.roll(layer, (SIZE // 2, SIZE // 2), axis=(0, 1))[400:1000, 300:1100]
            out = crop * base if mode == "multiply" else 1 - (1 - crop) * (1 - base)
            tiles.append((out * 255 + 0.5).astype(np.uint8))
        top = np.concatenate(tiles[:2], axis=1)
        bottom = np.concatenate(tiles[2:], axis=1)
        Image.fromarray(np.concatenate([top, bottom], axis=0), "RGB").save(args.preview)
        print("preview", args.preview)


if __name__ == "__main__":
    main()
