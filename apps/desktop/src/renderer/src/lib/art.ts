import { useSyncExternalStore } from "react"

import { reducedMotion } from "@/lib/motion"

/**
 * The art is drawn in layers that sit behind (or over) the interface and take
 * no clicks. A piece often has to know where something it decorates is (the
 * greeting, the message box, the ideas under it), without that thing knowing
 * about the piece: the thing names itself with `artAnchor`, and the piece asks
 * `anchorElement`.
 */
export type ArtAnchor = "greeting" | "message-box" | "ideas"

const anchors = new Map<ArtAnchor, HTMLElement>()
const listeners = new Set<() => void>()

const setters = new Map<ArtAnchor, (node: HTMLElement | null) => void>()

/** A ref callback: `<div ref={artAnchor("greeting")}>`. It is the same function every time, so React leaves it be. */
export function artAnchor(name: ArtAnchor): (node: HTMLElement | null) => void {
  let setter = setters.get(name)
  if (!setter) {
    setter = (node) => {
      if (node) anchors.set(name, node)
      else anchors.delete(name)
      for (const listener of listeners) listener()
    }
    setters.set(name, setter)
  }
  return setter
}

export function anchorElement(name: ArtAnchor): HTMLElement | null {
  return anchors.get(name) ?? null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The element that carries a name, kept up to date as it mounts and unmounts. */
export function useAnchor(name: ArtAnchor): HTMLElement | null {
  return useSyncExternalStore(subscribe, () => anchorElement(name))
}

/**
 * Says when the theme has changed and its colours can be read off the page.
 * Returns how to stop listening.
 *
 * The theme is a class on the page. Someone who has asked for less motion gets
 * every transition shortened to a hundredth of a millisecond (`styles.css`),
 * which also makes every colour a transition: read at the moment the class
 * flips, a computed colour is still the old theme's, and it stays so until
 * that transition has been started and then ticked. So then the word is passed
 * on a few frames later, when the new colours are there.
 */
export function onThemeChange(changed: () => void): () => void {
  let frame = 0
  const after = (frames: number): void => {
    frame = requestAnimationFrame(() => (frames > 1 ? after(frames - 1) : changed()))
  }
  const observer = new MutationObserver(() => {
    cancelAnimationFrame(frame)
    if (reducedMotion()) after(SETTLE_FRAMES)
    else changed()
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
  }
}

/** One frame for the styles to change, one for the transition to start, one for it to end, and one to spare. */
const SETTLE_FRAMES = 4
