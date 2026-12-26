import { createRoot } from "react-dom/client"
import type { Preferences } from "./preferences"
import { Settings } from "./Settings"
import "./settings.css"

const root = createRoot(document.getElementById("root")!)
let latest = -1
function render(state: Preferences | null) {
  if (!state || state.revision < latest) return
  latest = state.revision
  document.documentElement.dataset.theme = state.theme
  root.render(<Settings state={state} />)
}
window.settings.onState(render)
void window.settings.state().then(render)
