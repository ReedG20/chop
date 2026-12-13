import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

/** Where the generated test media lives. Not checked in. */
export const MEDIA_DIR = join(dirname(fileURLToPath(import.meta.url)), ".media")

export const MEDIA = {
  /** 6s, 1280 × 720, with sound. */
  street: join(MEDIA_DIR, "street.mp4"),
  /** 4s, silent. */
  lanterns: join(MEDIA_DIR, "lanterns.mp4"),
  /** 9s of audio. */
  drums: join(MEDIA_DIR, "drums.m4a"),
  poster: join(MEDIA_DIR, "poster.png"),
  /** Not media: importing it should be refused politely. */
  notes: join(MEDIA_DIR, "notes.txt"),
}

function ffmpeg(args: string[]): void {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" })
}

/** Makes the handful of small files the tests import. Runs once, before all tests. */
export default function globalSetup(): void {
  mkdirSync(MEDIA_DIR, { recursive: true })
  if (!existsSync(MEDIA.street)) {
    ffmpeg([
      "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=6",
      "-f", "lavfi", "-i", "sine=frequency=330:duration=6",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "30", "-c:a", "aac", "-shortest", MEDIA.street,
    ])
  }
  if (!existsSync(MEDIA.lanterns)) {
    ffmpeg([
      "-f", "lavfi", "-i", "color=c=0x1d3557:size=1280x720:rate=30:duration=4",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", MEDIA.lanterns,
    ])
  }
  if (!existsSync(MEDIA.drums)) {
    ffmpeg(["-f", "lavfi", "-i", "sine=frequency=110:beep_factor=4:duration=9", "-c:a", "aac", MEDIA.drums])
  }
  if (!existsSync(MEDIA.poster)) {
    ffmpeg(["-f", "lavfi", "-i", "color=c=0x8c4a6b:size=800x600", "-frames:v", "1", MEDIA.poster])
  }
  if (!existsSync(MEDIA.notes)) writeFileSync(MEDIA.notes, "not media\n")
}
