import { chord } from "../keybindings"
import { keyLabel } from "../platform"
import type { Shortcut } from "./preferences"

// Bindings keep Mac notation on every platform, with ⌘ standing for Ctrl.
// These belong to the system, the window or text editing.
const reserved = new Set(
  [..."QWMACVXZYR,0=-←→↑↓", "Space", "Return"].map((key) => "⌘" + key)
)
for (const keys of ["⇧⌘Z", "⇧⌘V", "⇧⌘R", "⇧⌘I", "⇧⌘="]) reserved.add(keys)

const modifiers = new Set([
  "Control",
  "Shift",
  "Alt",
  "AltGraph",
  "Meta",
  "CapsLock",
  "NumLock",
])
const recordable = /^[⌃⌥⇧⌘]*(?:[A-Z0-9←→↑↓[\]\\/.,\-=;'`]|Space|Return)$/

// The new keys, a reason they can't be used, or nothing while someone is
// still holding modifiers.
export function record(
  e: KeyboardEvent,
  item: Shortcut,
  shortcuts: Shortcut[]
): { keys?: string; warning?: string } {
  if (modifiers.has(e.key)) return {}
  const keys = chord(e)
  if (!recordable.test(keys))
    return { warning: "Choose a letter, number, arrow or punctuation key." }
  if (reserved.has(keys) || (keys.includes("⌃") && keys.includes("⌘")))
    return {
      warning: "That shortcut is reserved for the system or editing.",
    }
  // AltGr types characters, and Windows reports it as Ctrl and Alt together.
  const typing = e.getModifierState("AltGraph")
  const plain =
    (item.id === "quote" && keys === "⌥Return") ||
    (item.playback && !/[⌃⌥]/.test(keys) && !keys.endsWith("Return"))
  if (typing || (!keys.includes("⌘") && !plain))
    return { warning: `Include ${keyLabel("⌘")} in this shortcut.` }
  const other = shortcuts.find((s) => s.id !== item.id && s.keys === keys)
  if (other) return { warning: `Already assigned to “${other.label}”.` }
  return { keys }
}
