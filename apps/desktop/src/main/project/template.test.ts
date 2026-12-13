import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createProjectFiles, PAST_GUIDES, refreshProjectGuides } from "./template"

async function project(): Promise<string> {
  const dir = join(await mkdtemp(join(tmpdir(), "chop-guide-")), "Night Market")
  await createProjectFiles({ dir, name: "Night Market", preset: "portrait" })
  return dir
}

describe("refreshProjectGuides", () => {
  it("leaves a current guide alone", async () => {
    const dir = await project()
    expect(await refreshProjectGuides(dir)).toEqual([])
  })

  it("brings an untouched old guide up to date", async () => {
    const dir = await project()
    const current = await readFile(join(dir, "CLAUDE.md"), "utf8")
    for (const past of PAST_GUIDES) {
      await writeFile(join(dir, "CLAUDE.md"), past("Night Market"))
      await writeFile(join(dir, "AGENTS.md"), past("Night Market"))
      expect(await refreshProjectGuides(dir)).toEqual(["CLAUDE.md", "AGENTS.md"])
      expect(await readFile(join(dir, "CLAUDE.md"), "utf8")).toBe(current)
      expect(await readFile(join(dir, "AGENTS.md"), "utf8")).toBe(current)
    }
  })

  it("never rewrites a guide the person has changed", async () => {
    const dir = await project()
    const edited = `${PAST_GUIDES[0]!("Night Market")}\nAlways use yellow captions.\n`
    await writeFile(join(dir, "CLAUDE.md"), edited)
    expect(await refreshProjectGuides(dir)).toEqual([])
    expect(await readFile(join(dir, "CLAUDE.md"), "utf8")).toBe(edited)
  })

  it("is fine with a project that has no guide", async () => {
    const dir = await mkdtemp(join(tmpdir(), "chop-guide-"))
    expect(await refreshProjectGuides(dir)).toEqual([])
  })
})
