// Run the unit tests and every hidden Electron check.
// Pass part of a name to run only the matching ones, such as
//   bun run test:desktop startup storage
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { basename, join } from "node:path"

const root = import.meta.dirname
delete process.env.ELECTRON_RUN_AS_NODE
const checks = [
  {
    name: "unit",
    args: [
      "--test",
      "projects.test.mjs",
      "providers.test.mjs",
      "release.test.mjs",
    ],
  },
  { name: "community", args: ["--test", "community.test.mjs"] },
  // The longest check starts first so the others fill in around it.
  { name: "smoke", args: ["smoke.mjs"] },
  ...[
    "startup",
    "onboarding",
    "attachment",
    "audio",
    "storage",
    "clip-tools",
    "preview",
  ].map((name) => ({ name, args: [name + "-smoke.mjs"] })),
]
const filters = process.argv.slice(2)
const selected = checks.filter(
  ({ name }) => !filters.length || filters.some((f) => name.includes(f))
)
if (!selected.length) {
  console.error(
    "No matching check. Choose from " + checks.map((c) => c.name).join(", ")
  )
  process.exit(1)
}

if (!process.env.CHOP_APP) {
  const parent = process.env.npm_execpath
  const direct = /^bun(\.exe)?$/i.test(basename(parent ?? ""))
  execFileSync(direct ? parent : "bun", ["run", "build"], {
    cwd: root,
    stdio: "inherit",
    // Bun's global shim on Windows needs a shell.
    shell: !direct && process.platform === "win32",
  })
  // Electron downloads itself on first use. Do that once, before the checks
  // start side by side.
  await import("electron")
}

// Linux only draws windows that are shown. Give each check a display of its own
// so nothing appears on the desktop.
let command = () => [process.execPath]
if (process.platform === "linux") {
  if (spawnSync("which", ["xvfb-run"]).status !== 0) {
    console.error("Install xvfb to run the desktop checks.")
    process.exit(1)
  }
  delete process.env.WAYLAND_DISPLAY
  process.env.CHOP_TEST_DISPLAY = "1"
  // Looking for a free display isn't atomic, so start each worker apart.
  command = (worker) => [
    ...["xvfb-run", "-a", "-n", String(99 + worker * 20)],
    ...["-s", "-screen 0 1920x1200x24", process.execPath],
  ]
}

const results = []
function check({ name, args }, worker) {
  return new Promise((resolve) => {
    const started = Date.now()
    let output = ""
    const [cmd, ...prefix] = command(worker)
    const child = spawn(cmd, [...prefix, ...args], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    })
    child.stdout.on("data", (chunk) => (output += chunk))
    child.stderr.on("data", (chunk) => (output += chunk))
    child.on("error", (error) => (output += error.stack + "\n"))
    child.on("close", (code) => {
      const passed = code === 0
      const seconds = ((Date.now() - started) / 1000).toFixed(1)
      console.log(
        `\n── ${name} ${passed ? "passed" : "FAILED"} in ${seconds} s`
      )
      console.log(output.trimEnd())
      results.push({ name, passed, seconds })
      resolve()
    })
  })
}
const queue = [...selected]
await Promise.all(
  Array.from({ length: Math.min(4, queue.length) }, async (_, worker) => {
    while (queue.length) await check(queue.shift(), worker)
  })
)

const failed = results.filter((r) => !r.passed)
console.log("\nDesktop checks")
for (const { name } of selected) {
  const { passed, seconds } = results.find((r) => r.name === name)
  console.log(`  ${passed ? "pass" : "FAIL"}  ${name} (${seconds} s)`)
}
console.log(
  failed.length
    ? `${failed.length} of ${results.length} failed`
    : `All ${results.length} passed`
)
process.exitCode = failed.length ? 1 : 0
