const { spawn, execFile } = require("node:child_process")
const { readFile, realpath } = require("node:fs/promises")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const { createInterface } = require("node:readline")
const { parse } = require("smol-toml")

async function load(path, decode = JSON.parse) {
  try {
    return decode(await readFile(path, "utf8")) || {}
  } catch {
    return {}
  }
}
function setting(value) {
  return typeof value === "string" ? value.trim() : ""
}

const agyEffortOrder = ["none", "low", "medium", "high", "xhigh", "max"]
const agyLabelMarker = /\s*\((?:current|default)\)$/i
const agyLabelEffort = /^(.*?)\s*\((none|low|medium|high|xhigh|extra|max)\)$/i
const agySlugEffort = /^(.+)-(none|low|medium|high|xhigh|max)$/i

function normalizeAgyEffort(level) {
  const lower = String(level || "").toLowerCase()
  return lower === "extra" ? "xhigh" : lower
}

function parseAgyDefault(value) {
  const raw = setting(value).replace(agyLabelMarker, "").trim()
  if (!raw) return { model: "", effort: "" }
  const label = agyLabelEffort.exec(raw)
  if (label) {
    return {
      model: label[1].trim(),
      effort: normalizeAgyEffort(label[2]),
    }
  }
  const slug = agySlugEffort.exec(raw)
  if (slug) {
    return {
      model: slug[1],
      effort: normalizeAgyEffort(slug[2]),
    }
  }
  return { model: raw, effort: "" }
}

// Parse `agy models` output (`slug   Display Name (Effort)`).
// Effort-suffixed variants are grouped under their base model slug so Chop can
// drive model and reasoning effort independently, while fixed-effort models
// (such as Orchestrator) stay standalone with an empty levels array.
function parseAgyModels(stdout) {
  const grouped = new Map()
  for (const line of String(stdout).split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let slug = ""
    let label = ""
    const cols =
      /^([a-z0-9][a-z0-9._:/-]*[-./0-9][a-z0-9._/-]*)(?:\t+|\s{2,})(.+)$/i.exec(
        trimmed
      )
    if (cols) {
      slug = cols[1]
      label = cols[2].replace(agyLabelMarker, "").trim()
    } else if (
      /^[a-z0-9][a-z0-9._:/-]*[-./0-9][a-z0-9._/-]*$/i.test(trimmed)
    ) {
      slug = trimmed
    } else {
      continue
    }
    const slugMatch = agySlugEffort.exec(slug)
    const labelMatch = label ? agyLabelEffort.exec(label) : null
    if (slugMatch && (!label || labelMatch)) {
      const baseSlug = slugMatch[1]
      const level = normalizeAgyEffort(slugMatch[2])
      const baseLabel = labelMatch ? labelMatch[1].trim() : ""
      let entry = grouped.get(baseSlug)
      if (!entry) {
        entry = { slug: baseSlug, label: baseLabel, levels: new Set() }
        grouped.set(baseSlug, entry)
      }
      if (!entry.label && baseLabel) entry.label = baseLabel
      entry.levels.add(level)
    } else if (!grouped.has(slug)) {
      grouped.set(slug, { slug, label, levels: new Set() })
    }
  }
  return [...grouped.values()].map((entry) => ({
    slug: entry.slug,
    label: entry.label,
    levels: agyEffortOrder.filter((level) => entry.levels.has(level)),
  }))
}

// Only send model identifiers and effort levels across the renderer boundary.
exports.modelSettings = async function modelSettings(home, env = process.env) {
  const codex = env.CODEX_HOME || join(home, ".codex")
  const claude = env.CLAUDE_CONFIG_DIR || join(home, ".claude")
  const agy = join(home, ".gemini", "antigravity-cli")
  const [config, cache, settings, agySettings] = await Promise.all([
    load(join(codex, "config.toml"), parse),
    load(join(codex, "models_cache.json")),
    load(join(claude, "settings.json")),
    load(join(agy, "settings.json")),
  ])
  const profile = config.profiles?.[config.profile]
  const models = (Array.isArray(cache.models) ? cache.models : [])
    .filter((m) => m?.visibility === "list" && setting(m.slug))
    .map((m) => ({
      slug: m.slug,
      defaultEffort: setting(m.default_reasoning_level),
      levels: Array.isArray(m.supported_reasoning_levels)
        ? m.supported_reasoning_levels
            .map((l) => setting(l?.effort))
            .filter(Boolean)
        : [],
    }))
  return {
    models,
    codex: {
      model: setting(profile?.model ?? config.model),
      effort: setting(
        profile?.model_reasoning_effort ?? config.model_reasoning_effort
      ),
    },
    claude: {
      model: setting(
        env.ANTHROPIC_MODEL || settings.env?.ANTHROPIC_MODEL || settings.model
      ),
      effort: setting(
        env.CLAUDE_CODE_EFFORT_LEVEL ||
          settings.env?.CLAUDE_CODE_EFFORT_LEVEL ||
          settings.effortLevel
      ),
    },
    agy: parseAgyDefault(agySettings.model),
  }
}

// The CLI names the exact model behind each alias in its startup handshake.
// This never sends a prompt or uses the plan. Older CLIs simply answer less.
function handshake(command, env) {
  return new Promise((resolve) => {
    const child = spawn(
      command,
      [
        "-p",
        "--verbose",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--settings",
        JSON.stringify({ disableAllHooks: true }),
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
      ],
      { cwd: tmpdir(), env, stdio: ["pipe", "pipe", "ignore"] }
    )
    const finish = (models = []) => {
      clearTimeout(timer)
      resolve(models)
      child.kill()
    }
    const timer = setTimeout(finish, 8000)
    child.once("error", () => finish())
    child.once("close", () => finish())
    child.stdin.on("error", () => {})
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const message = JSON.parse(line)
        if (message.type !== "control_response") return
        const { models } = message.response.response
        finish(
          models
            .filter((m) => setting(m?.value))
            .map((m) => ({
              slug: m.value,
              resolved: setting(m.resolvedModel),
              older: m.overflow === true,
              levels: Array.isArray(m.supportedEffortLevels)
                ? m.supportedEffortLevels.filter(setting)
                : [],
            }))
        )
      } catch {
        finish()
      }
    })
    child.stdin.write(
      JSON.stringify({
        type: "control_request",
        request_id: "models",
        request: { subtype: "initialize" },
      }) + "\n"
    )
  })
}

let known
// Updating the CLI changes its real path, which refreshes the list at once.
exports.claudeModels = async function claudeModels(home, env = process.env) {
  const path = [
    env.PATH,
    join(home, ".local/bin"),
    join(home, ".bun/bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ].join(":")
  let command
  for (const folder of path.split(":")) {
    command = await realpath(join(folder, "claude")).catch(() => undefined)
    if (command) break
  }
  if (!command) return []
  const now = Date.now()
  if (known?.command !== command || now - known.time > 3600000) {
    const childEnv = { ...env, PATH: path }
    delete childEnv.ELECTRON_RUN_AS_NODE
    delete childEnv.CLAUDECODE
    const entry = { command, time: now, models: handshake(command, childEnv) }
    known = entry
    // Retry soon if the CLI was busy updating or signed out.
    void entry.models.then((models) => {
      if (!models.length) entry.time = now - 3600000 + 60000
    })
  }
  return known.models
}

let agyKnown
// Updating the CLI changes its real path, which refreshes the list at once.
exports.agyModels = async function agyModels(home, env = process.env) {
  const path = [
    env.PATH,
    join(home, ".local/bin"),
    join(home, ".bun/bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ].join(":")
  let command
  for (const folder of path.split(":")) {
    if (!folder) continue
    command = await realpath(join(folder, "agy")).catch(() => undefined)
    if (command) break
  }
  if (!command) return []
  const now = Date.now()
  if (agyKnown?.command !== command || now - agyKnown.time > 3600000) {
    const childEnv = { ...env, PATH: path }
    delete childEnv.ELECTRON_RUN_AS_NODE
    const entry = {
      command,
      time: now,
      models: new Promise((resolve) => {
        execFile(
          command,
          ["models"],
          {
            cwd: tmpdir(),
            env: childEnv,
            timeout: 12000,
            maxBuffer: 2 * 1024 * 1024,
          },
          (error, stdout) => {
            if (error) return resolve([])
            resolve(parseAgyModels(stdout))
          }
        )
      }),
    }
    agyKnown = entry
    // Retry soon if the CLI was busy updating or signed out.
    void entry.models.then((models) => {
      if (!models.length) entry.time = now - 3600000 + 60000
    })
  }
  return agyKnown.models
}
exports.parseAgyModels = parseAgyModels
