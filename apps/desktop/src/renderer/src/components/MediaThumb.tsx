import { Image01Icon, MusicNote01Icon, Video01Icon } from "@hugeicons/core-free-icons"

import { cn } from "@workspace/ui/lib/utils"

import type { MediaAsset } from "@shared/types"

import { useFilmstrip } from "@/lib/media"
import { duration, fileSize } from "@/lib/time"

import { Icon } from "./ui"

const KIND_ICON = { video: Video01Icon, audio: MusicNote01Icon, image: Image01Icon }

/** A small picture of a media file: a frame of a video, the image itself, or an icon for sound. */
export function MediaThumb({
  asset,
  baseUrl,
  width = 64,
  height = 40,
  className,
}: {
  asset: MediaAsset
  baseUrl: string
  width?: number
  height?: number
  className?: string
}) {
  const filmstrip = useFilmstrip(asset.kind === "video" ? asset : null)
  const frame = cn("shrink-0 overflow-hidden rounded-lg bg-muted", className)
  const size = { width, height }
  if (asset.kind === "image" && asset.readable) {
    return (
      <img
        src={`${baseUrl}${asset.path.split("/").map(encodeURIComponent).join("/")}`}
        alt=""
        draggable={false}
        loading="lazy"
        className={cn(frame, "object-cover")}
        style={size}
      />
    )
  }
  if (filmstrip) {
    // The tile a third of the way in is usually more telling than the first frame.
    const index = Math.floor(filmstrip.count / 3)
    // Tall footage in a wide thumbnail: fill the width and show the middle.
    const scale = Math.max(height / filmstrip.tileHeight, width / filmstrip.tileWidth)
    const tileWidth = filmstrip.tileWidth * scale
    const tileHeight = filmstrip.tileHeight * scale
    return (
      <div
        className={frame}
        style={{
          ...size,
          backgroundImage: `url("${filmstrip.url}")`,
          backgroundSize: `${filmstrip.count * tileWidth}px ${tileHeight}px`,
          backgroundPosition: `${-index * tileWidth + (width - tileWidth) / 2}px ${(height - tileHeight) / 2}px`,
          backgroundRepeat: "no-repeat",
        }}
      />
    )
  }
  return (
    <div className={cn(frame, "flex items-center justify-center text-muted-foreground")} style={size}>
      <Icon icon={KIND_ICON[asset.kind]} size={Math.min(18, Math.round(height * 0.5))} />
    </div>
  )
}

/** One line about a file: how long, how big. */
export function describeMedia(asset: MediaAsset): string {
  if (!asset.readable) return "Chop can't read this file"
  const parts: string[] = []
  if (asset.kind !== "image" && asset.duration !== null) parts.push(duration(asset.duration))
  if (asset.width && asset.height) parts.push(`${asset.width} × ${asset.height}`)
  if (parts.length === 0) parts.push(fileSize(asset.bytes))
  return parts.join(", ")
}
