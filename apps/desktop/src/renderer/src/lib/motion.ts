/**
 * True when the person has asked their system for less motion. The stylesheet
 * hears that by itself; anything moved by hand, on a canvas or frame by frame,
 * has to ask.
 */
export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}
