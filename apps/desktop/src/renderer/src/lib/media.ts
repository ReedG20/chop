import { useEffect, useState } from "react"

import type { Filmstrip, MediaAsset, Waveform } from "@shared/types"

import { useApp } from "@/store/app"

import { api } from "./api"

/** What is being dragged out of the media panel. Drag events can't carry it while hovering. */
let dragged: MediaAsset | null = null

export const ASSET_MIME = "application/x-chop-asset"

export function setDraggedAsset(asset: MediaAsset | null): void {
  dragged = asset
}

export function draggedAsset(): MediaAsset | null {
  return dragged
}

/** The project file a clip's `src` points at, if it is one. */
export function assetForSrc(src: string | null, media: MediaAsset[]): MediaAsset | null {
  if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//")) return null
  let path = src.split(/[?#]/)[0] ?? src
  try {
    path = decodeURI(path)
  } catch {
    // A stray percent sign: use the path as written.
  }
  path = path.replace(/^\.\//, "").replace(/^\//, "")
  return media.find((asset) => asset.path === path) ?? null
}

export function clipSeconds(asset: MediaAsset): number {
  return asset.kind === "image" ? 5 : (asset.duration ?? 5)
}

const waveforms = new Map<string, Promise<Waveform | null>>()
const filmstrips = new Map<string, Promise<Filmstrip | null>>()

function cacheKey(asset: MediaAsset): string {
  // The address is part of it: a project is served from a new one each time it
  // is opened, and a thumbnail remembered from the last one no longer loads.
  const project = useApp.getState().project?.baseUrl ?? ""
  return `${project}\n${asset.path}\n${asset.bytes}`
}

function useCached<T>(
  cache: Map<string, Promise<T | null>>,
  asset: MediaAsset | null,
  load: (path: string) => Promise<T | null>
): T | null {
  const key = asset ? cacheKey(asset) : null
  const [value, setValue] = useState<{ key: string; data: T } | null>(null)
  useEffect(() => {
    if (!asset || !key) return
    let live = true
    let promise = cache.get(key)
    if (!promise) {
      promise = load(asset.path).catch(() => null)
      cache.set(key, promise)
    }
    void promise.then((data) => {
      if (live && data) setValue({ key, data })
    })
    return () => {
      live = false
    }
    // `asset` is identified by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return value && value.key === key ? value.data : null
}

export function useWaveform(asset: MediaAsset | null): Waveform | null {
  const wanted = asset && asset.readable && (asset.kind === "audio" || asset.hasAudio) ? asset : null
  return useCached(waveforms, wanted, (path) => api.invoke("project:waveform", path))
}

export function useFilmstrip(asset: MediaAsset | null): Filmstrip | null {
  const wanted = asset && asset.readable && asset.kind === "video" ? asset : null
  return useCached(filmstrips, wanted, (path) => api.invoke("project:filmstrip", path))
}
