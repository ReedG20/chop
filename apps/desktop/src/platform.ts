// The preload reports process.platform. Everything the interface words or
// binds differently outside macOS is decided here.
export const platform = window.chop?.platform ?? "darwin"
export const mac = platform === "darwin"
const windows = platform === "win32"

export const trash = windows ? "Recycle Bin" : "Trash"
export const fileManager = mac ? "Finder" : windows ? "File Explorer" : "Files"
// As in "saved on this Mac".
export const device = mac ? "Mac" : windows ? "PC" : "computer"

// The modifier that means "command": ⌘ on a Mac, Ctrl elsewhere.
export function primary(e: { metaKey: boolean; ctrlKey: boolean }) {
  return mac ? e.metaKey : e.ctrlKey
}

// PC layouts move Z and Y, so go by the letter typed where there is one.
export function letterCode(e: { key: string; code: string }) {
  return !mac && /^[a-z]$/i.test(e.key) ? "Key" + e.key.toUpperCase() : e.code
}

const words: Record<string, string> = {
  "⌘": "Ctrl",
  "⌃": "Ctrl",
  "⌥": "Alt",
  "⇧": "Shift",
}
const order = ["Ctrl", "Alt", "Shift"]
// Shortcuts are stored in Mac notation on every platform, with ⌘ standing for
// the primary modifier. Translate only where one is shown.
export function keyLabel(keys: string) {
  if (mac) return keys
  const modifiers = keys.match(/^[⌃⌥⇧⌘]*/)![0]
  const key = keys.slice(modifiers.length)
  const names = [...modifiers].map((symbol) => words[symbol]!)
  return [
    ...order.filter((name) => names.includes(name)),
    ...(key
      ? [
          key === "Return" || key === "↩"
            ? "Enter"
            : key === "⌫"
              ? "Backspace"
              : key,
        ]
      : []),
  ].join("+")
}
