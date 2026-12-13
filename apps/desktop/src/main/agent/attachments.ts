import { randomUUID } from "node:crypto"
import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises"
import { basename, join, normalize, sep } from "node:path"

import type { Attachment } from "@shared/types"

/**
 * Files attached to a message live here, inside the project's private folder:
 * where Claude Code can read them, and out of the project's media.
 */
const FOLDER = ".chop/attachments"

/** A name that is safe as a file name and reads cleanly in a list. */
function tidy(name: string): string {
  const cleaned = basename(name).replace(/[^\w.\-]+/g, "-").replace(/^-+|-+$/g, "")
  return cleaned || "file"
}

/** True for a path that is one of Chop's own attachment copies, and nothing else in the project. */
export function isAttachment(path: string): boolean {
  const clean = normalize(path).split(sep).join("/")
  return clean.startsWith(`${FOLDER}/`) && !clean.includes("..") && clean.length > FOLDER.length + 1
}

/** Copies files in, so they are still there when Claude Code reads them and when the chat is reopened. */
export async function stageAttachments(
  projectDir: string,
  input: { paths: string[]; files: { name: string; data: ArrayBuffer }[] }
): Promise<{ attachments: Attachment[]; skipped: string[] }> {
  const attachments: Attachment[] = []
  const skipped: string[] = []
  await mkdir(join(projectDir, FOLDER), { recursive: true })
  const place = (name: string): string => `${FOLDER}/${randomUUID().slice(0, 8)}-${tidy(name)}`

  for (const source of input.paths) {
    const name = basename(source)
    try {
      if (!(await stat(source)).isFile()) throw new Error("not a file")
      const path = place(name)
      await copyFile(source, join(projectDir, path))
      attachments.push({ name, path })
    } catch {
      skipped.push(name)
    }
  }
  for (const file of input.files) {
    const name = basename(file.name) || "Pasted file"
    try {
      const path = place(name)
      await writeFile(join(projectDir, path), Buffer.from(file.data))
      attachments.push({ name, path })
    } catch {
      skipped.push(name)
    }
  }
  return { attachments, skipped }
}

export async function discardAttachment(projectDir: string, path: string): Promise<void> {
  if (!isAttachment(path)) return
  await rm(join(projectDir, path), { force: true })
}
