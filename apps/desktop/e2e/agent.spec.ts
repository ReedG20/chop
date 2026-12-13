import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test, type Chop } from "./app"
import { MEDIA } from "./media"

/**
 * These tests hold real conversations with Claude Code, on whatever account
 * this machine is signed in to. They cost a little usage and a minute or two,
 * so they only run when asked for: CHOP_E2E_AGENT=1 bun run test:e2e
 */
test.skip(process.env.CHOP_E2E_AGENT !== "1", "Set CHOP_E2E_AGENT=1 to run tests that use Claude Code")
test.describe.configure({ timeout: 300_000 })

interface Thread {
  status: string
  queued: number
  requests: string[]
  items: { kind: string; text: string; name: string; status: string; stopped: boolean }[]
}

function thread(chop: Chop): Promise<Thread> {
  return chop.page.evaluate(() => {
    const state = (window as any).__chop.useChat.getState().thread
    return {
      status: state.status,
      queued: state.queued.length,
      requests: state.requests.map((request: any) => `${request.kind}:${request.toolName ?? ""}`),
      items: state.items.map((item: any) => ({
        kind: item.kind,
        text: item.text ?? "",
        name: item.name ?? "",
        status: item.status ?? "",
        stopped: item.stopped ?? false,
      })),
    }
  })
}

async function ready(chop: Chop): Promise<void> {
  await chop.page.waitForFunction(
    () => (window as any).__chop.useApp.getState().toolchain.claude.state !== "checking",
    null,
    { timeout: 90_000 }
  )
  const state = await chop.page.evaluate(() => (window as any).__chop.useApp.getState().toolchain.claude.state)
  expect(state, "Claude Code must be installed and signed in for these tests").toBe("ready")
}

async function send(chop: Chop, text: string): Promise<void> {
  await chop.page.getByTestId("composer").fill(text)
  await chop.page.getByTestId("send").click()
  await expect(chop.page.getByTestId("composer")).toHaveValue("")
}

const turns = async (chop: Chop) => (await thread(chop)).items.filter((item) => item.kind === "turn").length

async function turnEnds(chop: Chop, after: number, timeout = 240_000): Promise<Thread> {
  await expect
    .poll(async () => (await thread(chop)).status === "idle" && (await turns(chop)) > after, { timeout })
    .toBe(true)
  return thread(chop)
}

async function setPermission(chop: Chop, permission: "ask" | "edit" | "full"): Promise<void> {
  await chop.page.evaluate(
    (value) => (window as any).__chop.useApp.getState().setSettings({ permission: value }),
    permission
  )
}

async function projectWithFootage(chop: Chop, name: string): Promise<void> {
  await chop.newProject(name)
  await chop.importMedia([MEDIA.street])
  await chop.addToTimeline("street.mp4")
  await ready(chop)
}

test("makes an edit from a message, and one undo takes the whole turn back", async ({ chop }) => {
  await projectWithFootage(chop, "Agent Edit")
  await setPermission(chop, "edit")
  await send(
    chop,
    'Add a big white title that says "Night Market" over the first 3 seconds. No animation. Keep it simple and skip the checks.'
  )
  const done = await turnEnds(chop, 0)
  expect(done.items.some((item) => item.kind === "assistant" && item.text.length > 0)).toBe(true)
  // It read Chop's own guide before touching the composition.
  expect(done.items.some((item) => item.kind === "tool" && item.name === "Skill")).toBe(true)

  const state = await chop.snapshot()
  const title = state.clips.find((clip) => clip.kind === "text")
  expect(title, "a text clip on the timeline").toBeTruthy()
  expect(title!.start).toBe(0)
  expect(title!.duration).toBe(3)
  expect(state.issues).toBe(0)
  expect(state.undo).toBe("Chop's edit")

  await chop.page.getByTestId("undo").click()
  await expect.poll(async () => (await chop.snapshot()).clips.map((clip) => clip.id)).toEqual(["street"])
})

test("asks before editing, and a typed reply redirects it", async ({ chop }) => {
  await projectWithFootage(chop, "Agent Ask")
  await setPermission(chop, "ask")
  await send(chop, 'Add a text clip that says "Hello" over the first 2 seconds. No animation, and skip the checks.')

  await expect(chop.page.getByTestId("permission-request")).toBeVisible({ timeout: 120_000 })
  await expect(chop.page.getByTestId("permission-request")).toContainText("index.html")
  expect((await chop.snapshot()).clips).toHaveLength(1)

  // Typing while it waits turns the request down and says what to do instead.
  await send(chop, 'Make it say "Hello there" instead.')
  await expect(chop.page.getByTestId("permission-request")).toBeVisible({ timeout: 120_000 })
  await chop.page.getByTestId("allow").click()
  // It may need to ask again for a follow-up edit.
  await expect
    .poll(
      async () => {
        const now = await thread(chop)
        if (now.requests.length > 0) await chop.page.getByTestId("allow").click().catch(() => {})
        return now.status === "idle" && now.items.some((item) => item.kind === "turn")
      },
      { timeout: 240_000 }
    )
    .toBe(true)

  const after = await thread(chop)
  expect(after.items.some((item) => item.kind === "tool" && item.status === "denied")).toBe(true)
  expect(readFileSync(join(chop.projectDir("Agent Ask"), "index.html"), "utf8")).toContain("Hello there")
})

test("answers a question, stops mid-turn, and keeps the chat across a restart", async ({ chop }) => {
  await projectWithFootage(chop, "Agent Chat")
  await setPermission(chop, "edit")

  await send(
    chop,
    "Use the AskUserQuestion tool to ask me whether the title should be red or blue. Then tell me which I picked in one short sentence. Do not edit anything."
  )
  const question = chop.page.getByTestId("question-request")
  await expect(question).toBeVisible({ timeout: 120_000 })
  await question.getByRole("radio", { name: /blue/i }).first().click()
  await question.getByRole("button", { name: "Answer" }).click()
  const answered = await turnEnds(chop, 0)
  expect(answered.items.findLast((item) => item.kind === "assistant")!.text.toLowerCase()).toContain("blue")

  // Stop a long answer part-way.
  await send(chop, "Without using any tools, write a 900 word essay about night markets.")
  await expect
    .poll(async () => (await thread(chop)).items.findLast((item) => item.kind === "assistant")!.text.length, {
      timeout: 90_000,
    })
    .toBeGreaterThan(400)
  await chop.page.getByTestId("stop").click()
  const stopped = await turnEnds(chop, 1, 60_000)
  expect(stopped.items.findLast((item) => item.kind === "turn")!.stopped).toBe(true)

  // The session is still good after a stop.
  await send(chop, "Without using any tools, reply with only the word: alive")
  const alive = await turnEnds(chop, 2, 90_000)
  expect(alive.items.findLast((item) => item.kind === "assistant")!.text.toLowerCase()).toContain("alive")
  const count = alive.items.length

  await chop.relaunch()
  await chop.page.getByTestId("recent-project").click()
  await chop.page.getByTestId("editor").waitFor()
  await expect.poll(async () => (await thread(chop).catch(() => null))?.items.length).toBe(count)
  await ready(chop)
  await send(chop, "Without using any tools: which colour did I pick earlier? One word.")
  const resumed = await turnEnds(chop, 3, 120_000)
  expect(resumed.items.findLast((item) => item.kind === "assistant")!.text.toLowerCase()).toContain("blue")
})

test("reads a file attached to a message, without adding it to the project's media", async ({ chop }) => {
  const { page } = chop
  await chop.newProject("Attached", { editor: false })
  await ready(chop)
  await setPermission(chop, "edit")
  const before = await turns(chop)

  // notes.txt holds the words "not media".
  await page.getByTestId("attach-input").setInputFiles([MEDIA.notes])
  await expect(page.getByTestId("attachment")).toHaveCount(1)
  await send(chop, "Reply with exactly the text of the attached file, in capital letters, and nothing else.")
  // It goes with the message, and the message box is clear for the next one.
  await expect(page.getByTestId("attachments")).toHaveCount(0)
  await expect(page.getByTestId("message-user").getByTestId("attachment")).toHaveText(/notes\.txt/)

  const done = await turnEnds(chop, before)
  const reply = done.items.filter((item) => item.kind === "assistant").at(-1)?.text ?? ""
  expect(reply).toContain("NOT MEDIA")
  expect((await chop.snapshot()).media).toHaveLength(0)
})

test("a message sent mid-turn waits below the work, and a stop hands it back", async ({ chop }) => {
  await projectWithFootage(chop, "Agent Queue")
  await setPermission(chop, "edit")
  const lastAnswer = async () => (await thread(chop)).items.findLast((item) => item.kind === "assistant")?.text ?? ""

  await send(chop, "Without using any tools, write a 500 word essay about night markets.")
  await expect.poll(lastAnswer, { timeout: 90_000 }).not.toBe("")
  await send(chop, "Without using any tools, reply with only the word: second")
  const queued = chop.page.getByTestId("message-queued")
  await expect(queued).toContainText("second")
  // Not in the thread yet, so not in the middle of the essay's turn.
  expect((await thread(chop)).items.filter((item) => item.kind === "user")).toHaveLength(1)

  const after = await turnEnds(chop, 1, 240_000)
  await expect(queued).toHaveCount(0)
  const kinds = after.items.map((item) => item.kind)
  const firstTurn = kinds.indexOf("turn")
  const secondMessage = after.items.findIndex((item) => item.kind === "user" && item.text.includes("second"))
  // It joined the thread right where its own turn began.
  expect(secondMessage).toBe(firstTurn + 1)
  expect((await lastAnswer()).toLowerCase()).toContain("second")

  // A stop leaves a queued message unsent and puts it back in the message box.
  await send(chop, "Without using any tools, write a 500 word essay about street food.")
  await expect.poll(lastAnswer, { timeout: 90_000 }).not.toContain("second")
  await send(chop, "Reply with only the word: third")
  await expect(queued).toContainText("third")
  await chop.page.getByTestId("stop").click()
  await turnEnds(chop, 2, 60_000)
  await expect(queued).toHaveCount(0)
  await expect(chop.page.getByTestId("composer")).toHaveValue("Reply with only the word: third")
  expect((await thread(chop)).items.some((item) => item.kind === "user" && item.text.includes("third"))).toBe(false)
})
