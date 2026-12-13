import { useEffect, useRef, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { assetForSrc } from "@/lib/media"
import { duration, timecode } from "@/lib/time"
import { useTrim } from "@/lib/trim"
import { useApp } from "@/store/app"

/** One frame of a source file, kept on whatever moment it was last asked for. */
function EdgeFrame({ url, time }: { url: string; time: number }) {
  const video = useRef<HTMLVideoElement>(null)
  const wanted = useRef(time)
  wanted.current = time
  // Until the first frame has arrived the composition stays in view, rather than a black stage.
  const [shown, setShown] = useState(false)

  // A seek takes a while on some footage, so only the latest moment asked for is chased.
  function chase(): void {
    const node = video.current
    if (!node || node.readyState < 1 || node.seeking) return
    if (Math.abs(node.currentTime - wanted.current) > 0.001) node.currentTime = wanted.current
    else if (node.readyState >= 2) setShown(true)
  }

  useEffect(chase, [time])

  return (
    <video
      ref={video}
      src={url}
      muted
      playsInline
      preload="auto"
      onLoadedMetadata={chase}
      onLoadedData={chase}
      onSeeked={chase}
      className={cn("absolute inset-0 size-full bg-black object-contain", !shown && "opacity-0")}
    />
  )
}

/**
 * Laid over the stage while an edge of a clip is dragged: the frame of the
 * source the clip will now begin or end on, when that is, and how long the
 * clip has become. The composition itself only changes once the edge is let go.
 */
export function TrimFrame() {
  const trim = useTrim((state) => state.trim)
  const baseUrl = useApp((state) => state.project?.baseUrl ?? "")
  const media = useApp((state) => state.project?.media)
  const fps = useApp((state) => state.project?.composition.root?.fps ?? 30)
  if (!trim) return null

  const { clip, edge, start, length, mediaStart } = trim
  const asset = clip.kind === "video" && media ? assetForSrc(clip.src, media) : null
  // The last frame a clip shows is the one before its end.
  const sourceTime =
    edge === "start" ? mediaStart : Math.max(mediaStart, mediaStart + length * clip.playbackRate - 1 / fps)

  return (
    <div className="pointer-events-none absolute inset-0 z-[3]" data-testid="trim-frame">
      {asset?.readable && baseUrl && (
        <EdgeFrame url={`${baseUrl}${asset.path.split("/").map(encodeURIComponent).join("/")}`} time={sourceTime} />
      )}
      <div className="absolute inset-x-0 bottom-3 flex justify-center px-2">
        <div className="flex items-baseline gap-2 rounded-full bg-black/65 px-3 py-1 text-xs whitespace-nowrap text-white backdrop-blur-sm">
          <span className="font-medium">
            {edge === "start" ? "Starts at " : "Ends at "}
            <span className="font-mono">{timecode(edge === "start" ? start : start + length)}</span>
          </span>
          <span className="opacity-70">{duration(length)} long</span>
        </div>
      </div>
    </div>
  )
}
