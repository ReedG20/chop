import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { basename, join } from "node:path"

import { app } from "electron"

import type { AppSettings, RecentProject } from "@shared/types"

import { readJson, writeJson } from "./files"

const MAX_RECENTS = 24

interface StoredRecent {
  path: string
  name: string
  openedAt: number
}

function defaults(): AppSettings {
  return {
    theme: "system",
    paper: true,
    koi: true,
    model: null,
    effort: null,
    permission: "edit",
    claudePath: null,
    // Tests point this somewhere disposable so they never write into Movies.
    projectsDir: process.env.CHOP_PROJECTS_DIR || join(homedir(), "Movies", "Chop"),
    snapping: true,
  }
}

/** Settings and the recent-projects list, kept as two JSON files in userData. */
export class AppStore {
  private settingsValue: AppSettings = defaults()
  private recentsValue: StoredRecent[] = []

  private get settingsPath(): string {
    return join(app.getPath("userData"), "settings.json")
  }

  private get recentsPath(): string {
    return join(app.getPath("userData"), "recents.json")
  }

  async load(): Promise<void> {
    const saved = await readJson<Partial<AppSettings>>(this.settingsPath, {})
    this.settingsValue = sanitize({ ...defaults(), ...saved })
    const recents = await readJson<StoredRecent[]>(this.recentsPath, [])
    this.recentsValue = Array.isArray(recents)
      ? recents.filter((r) => typeof r?.path === "string")
      : []
  }

  get settings(): AppSettings {
    return this.settingsValue
  }

  async setSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.settingsValue = sanitize({ ...this.settingsValue, ...patch })
    await writeJson(this.settingsPath, this.settingsValue)
    return this.settingsValue
  }

  recents(): RecentProject[] {
    return this.recentsValue.map((recent) => ({
      ...recent,
      exists: existsSync(join(recent.path, "index.html")),
    }))
  }

  async touchRecent(path: string, name?: string): Promise<void> {
    this.recentsValue = [
      { path, name: name ?? basename(path), openedAt: Date.now() },
      ...this.recentsValue.filter((recent) => recent.path !== path),
    ].slice(0, MAX_RECENTS)
    await writeJson(this.recentsPath, this.recentsValue)
    app.addRecentDocument(path)
  }

  async forgetRecent(path: string): Promise<void> {
    this.recentsValue = this.recentsValue.filter((recent) => recent.path !== path)
    await writeJson(this.recentsPath, this.recentsValue)
  }
}

function sanitize(settings: AppSettings): AppSettings {
  const fallback = defaults()
  return {
    theme: ["system", "light", "dark"].includes(settings.theme)
      ? settings.theme
      : fallback.theme,
    paper: settings.paper !== false,
    koi: settings.koi !== false,
    model: typeof settings.model === "string" && settings.model ? settings.model : null,
    effort: typeof settings.effort === "string" && settings.effort ? settings.effort : null,
    permission: ["ask", "edit", "full"].includes(settings.permission)
      ? settings.permission
      : fallback.permission,
    claudePath:
      typeof settings.claudePath === "string" && settings.claudePath.trim()
        ? settings.claudePath.trim()
        : null,
    projectsDir:
      typeof settings.projectsDir === "string" && settings.projectsDir
        ? settings.projectsDir
        : fallback.projectsDir,
    snapping: settings.snapping !== false,
  }
}
