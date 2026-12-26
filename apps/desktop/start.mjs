// An inherited ELECTRON_RUN_AS_NODE would start Electron as plain Node.
delete process.env.ELECTRON_RUN_AS_NODE
import { spawn } from "node:child_process"
import electron from "electron"
const child = spawn(electron, [".", ...process.argv.slice(2)], {
  cwd: import.meta.dirname,
  stdio: "inherit",
})
child.on("exit", (code) => process.exit(code ?? 1))
