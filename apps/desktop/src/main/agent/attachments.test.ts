import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { discardAttachment, isAttachment, stageAttachments } from "./attachments"
import { attachedBlock } from "./prompt"

let dir = ""
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "chop-attach-"))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe("attachments", () => {
  it("copies a file into the private folder and keeps its own name for show", async () => {
    const source = join(dir, "my reference (final).png")
    await writeFile(source, "picture")
    const { attachments, skipped } = await stageAttachments(dir, { paths: [source], files: [] })
    expect(skipped).toEqual([])
    expect(attachments).toHaveLength(1)
    const [file] = attachments
    expect(file!.name).toBe("my reference (final).png")
    expect(file!.path).toMatch(/^\.chop\/attachments\/[0-9a-f]{8}-my-reference-final-\.png$/)
    expect(await readFile(join(dir, file!.path), "utf8")).toBe("picture")
  })

  it("writes out a pasted file that has no place on disk", async () => {
    const data = new TextEncoder().encode("pasted").buffer as ArrayBuffer
    const { attachments } = await stageAttachments(dir, { paths: [], files: [{ name: "image.png", data }] })
    expect(await readFile(join(dir, attachments[0]!.path), "utf8")).toBe("pasted")
  })

  it("skips folders and files that are not there", async () => {
    const { attachments, skipped } = await stageAttachments(dir, { paths: [dir, join(dir, "gone.txt")], files: [] })
    expect(attachments).toEqual([])
    expect(skipped).toHaveLength(2)
  })

  it("only ever treats its own copies as attachments", async () => {
    expect(isAttachment(".chop/attachments/ab12cd34-note.txt")).toBe(true)
    expect(isAttachment(".chop/attachments/../threads/x.json")).toBe(false)
    expect(isAttachment(".chop/threads/x.json")).toBe(false)
    expect(isAttachment("/etc/passwd")).toBe(false)
    expect(isAttachment("assets/take.mov")).toBe(false)
    expect(isAttachment(".chop/attachments/")).toBe(false)

    // Discarding anything else is refused, so a stray path can't delete project files.
    await writeFile(join(dir, "index.html"), "video")
    await discardAttachment(dir, "index.html")
    expect(await readFile(join(dir, "index.html"), "utf8")).toBe("video")
  })

  it("discards a copy that was not sent", async () => {
    const source = join(dir, "note.txt")
    await writeFile(source, "words")
    const { attachments } = await stageAttachments(dir, { paths: [source], files: [] })
    await discardAttachment(dir, attachments[0]!.path)
    await expect(readFile(join(dir, attachments[0]!.path))).rejects.toThrow()
  })

  it("lists what was attached for Claude Code, and says nothing when there is nothing", () => {
    expect(attachedBlock([])).toBe("")
    expect(attachedBlock([{ name: "look.png", path: ".chop/attachments/ab12cd34-look.png" }])).toBe(
      "<attached>\n- .chop/attachments/ab12cd34-look.png (look.png)\n</attached>"
    )
  })
})
