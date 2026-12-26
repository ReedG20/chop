import { useEffect, useState } from "react"
import type { ModelSettings, Provider } from "./library"
import { modelChoices, modelName } from "./modelChoices"

type Picks = Record<string, string>
const providers = ["codex", "claude", "agy"] as const
const isProvider = (value: string): value is Provider =>
  (providers as readonly string[]).includes(value)

function resolve(
  catalog: ModelSettings | undefined,
  provider: Provider,
  get: (key: string) => string,
  set: (key: string, value: string) => void
) {
  const modelKey = "model." + provider
  const model = get(modelKey)
  const models = catalog?.models ?? []
  const defaults = catalog?.[provider]
  const automatic =
    provider === "claude"
      ? "Claude chooses"
      : provider === "agy"
        ? "Antigravity chooses"
        : "Codex chooses"
  const claude = provider === "claude" ? (catalog?.claudeModels ?? []) : []
  const agy = provider === "agy" ? (catalog?.agyModels ?? []) : []
  const known = claude.filter((m) => m.slug !== "default")
  const { choices, older } = modelChoices(
    provider === "codex"
      ? models.map((m) => m.slug)
      : provider === "agy"
        ? agy.map((m) => m.slug)
        : known.length
          ? known.filter((m) => !m.older).map((m) => m.slug)
          : ["opus", "sonnet", "haiku"],
    known.some((m) => m.older && m.slug === model) ? "" : model
  )
  older.push(...known.filter((m) => m.older).map((m) => m.slug))
  // An alias follows the newest version. Say which one the CLI will run.
  const label = (id: string) => {
    if (provider === "agy") {
      const match = agy.find((m) => m.slug === id || m.label === id)
      return match?.label || modelName(id)
    }
    const slug = id.replace(/\[1m\]$/i, "")
    const resolved = claude.find((m) => m.slug === slug)?.resolved
    return modelName(resolved ? resolved + id.slice(slug.length) : id)
  }
  const defaultModel =
    defaults?.model ||
    (provider === "claude"
      ? claude.find((m) => m.slug === "default")?.resolved
      : "") ||
    ""
  const effortKey = "effort." + provider + "." + model
  const selectedModel = models.find(
    (m) => m.slug === (model || defaults?.model)
  )
  const agyTarget = model || defaults?.model
  const agyModel = agy.find(
    (m) => m.slug === agyTarget || (m.label && m.label === agyTarget)
  )
  const claudeModel = claude.find((m) => m.slug === (model || defaultModel))
  const levels =
    provider === "claude"
      ? claudeModel?.levels.length
        ? claudeModel.levels
        : ["low", "medium", "high", "xhigh", "max"]
      : provider === "agy"
        ? agyModel
          ? agyModel.levels
          : ["low", "medium", "high", "xhigh", "max"]
        : selectedModel?.levels.filter((l) =>
            [
              "minimal",
              "low",
              "medium",
              "high",
              "xhigh",
              "max",
              "ultra",
              "persistent",
              "none",
            ].includes(l)
          )
  const options =
    provider === "agy" && agyModel
      ? agyModel.levels
      : levels?.length
        ? levels
        : ["low", "medium", "high", "xhigh"]
  const preferred = get(effortKey)
  const effort = options.includes(preferred) ? preferred : ""
  const configured =
    defaults?.effort ||
    (provider === "codex" ? selectedModel?.defaultEffort : "")
  const reasoning = {
    automatic,
    defaultModel: defaultModel && label(defaultModel),
    defaultEffort: configured && options.includes(configured) ? configured : "",
    effort,
    options,
    pick: (value: string) => set(effortKey, value),
  }
  return {
    provider,
    model,
    choices,
    older,
    labels: Object.fromEntries(
      [model, ...choices, ...older].filter(Boolean).map((id) => [id, label(id)])
    ),
    reasoning,
    pickModel: (value: string) => set(modelKey, value),
    pickProvider: (value: Provider) => set("agent", value),
    effortKey,
  }
}

export function useAgentSettings(
  storageKey: string,
  address: string,
  detected: Provider,
  previous?: Provider
) {
  const [catalog, setModels] = useState<ModelSettings>()
  useEffect(() => {
    const refresh = () => window.chop.models().then(setModels)
    void refresh()
    window.addEventListener("focus", refresh)
    return () => window.removeEventListener("focus", refresh)
  }, [])
  // Existing global model and effort preferences become the defaults.
  const [defaults, setDefaults] = useState<Picks>({})
  const get = (key: string) => defaults[key] ?? localStorage.getItem(key) ?? ""
  const save = (key: string, value: string) => {
    localStorage.setItem(key, value)
    setDefaults((old) => ({ ...old, [key]: value }))
  }
  const agent = get("agent")
  const fallback = isProvider(agent) ? agent : detected
  const [threads, setThreads] = useState<Record<string, Picks>>(() =>
    JSON.parse(localStorage.getItem(storageKey) || "{}")
  )
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(threads))
  }, [storageKey, threads])
  const picks = threads[address] ?? {}
  const provider = isProvider(picks.agent)
    ? picks.agent
    : (previous ?? fallback)
  const current = resolve(
    catalog,
    provider,
    (key) => picks[key] ?? get(key),
    (key, value) => {
      setThreads((old) => ({
        ...old,
        [address]: { ...old[address], agent: provider, [key]: value },
      }))
    }
  )
  // A sent draft gets a permanent thread address. Leave its reusable
  // “New video” slot clean and keep this thread's choices across restarts.
  function rememberThread(target: string) {
    setThreads((old) => {
      const next = { ...old }
      delete next[address]
      next[target] = {
        ...old[address],
        agent: provider,
        ["model." + provider]: current.model,
        [current.effortKey]: current.reasoning.effort,
      }
      return next
    })
  }
  return {
    current,
    defaults: resolve(catalog, fallback, get, save),
    rememberThread,
  }
}
