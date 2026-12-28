import { mac } from "./platform"

// Only macOS menus draw a second line. Elsewhere the detail joins the label.
export function detailed(label: string, detail?: string) {
  if (mac) return { label, sublabel: detail }
  return { label: detail ? label + " — " + detail : label }
}
