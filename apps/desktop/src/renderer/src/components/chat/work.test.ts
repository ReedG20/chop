import { describe as suite, expect, it } from "vitest"

import type { ThreadItem } from "@shared/types"

import { current, describe, gist, group, highlights, label, latestThought, sentence, steps, type Surroundings } from "./work"

const project = "/Users/sam/Movies/Chop/Night Market"
const around: Surroundings = {
  projectPath: project,
  media: [
    { name: "take.mov", kind: "video" },
    { name: "Street food.mp4", kind: "video" },
    { name: "logo.png", kind: "image" },
    { name: "a.wav", kind: "audio" },
  ],
}

type Tool = Extract<ThreadItem, { kind: "tool" }>
let count = 0
function tool(name: string, input: Record<string, unknown> = {}, status: Tool["status"] = "done"): Tool {
  count++
  return { id: `t${count}`, kind: "tool", toolUseId: `u${count}`, name, input, status, result: null }
}
const bash = (command: string, description?: string, status: Tool["status"] = "done"): Tool =>
  tool("Bash", description ? { command, description } : { command }, status)
function thought(text: string, streaming = false): Extract<ThreadItem, { kind: "thinking" }> {
  count++
  return { id: `k${count}`, kind: "thinking", text, streaming }
}
const said = (item: Tool): string => label(describe(item, around), "done")

suite("describe", () => {
  it("hears a transcription as listening, and names the recording", () => {
    const work = describe(bash(`cd "${project}"; S=/tmp/scratch; hyperframes transcribe assets/take.mov --out $S/take.json`), around)
    expect(work).toMatchObject({ kind: "listen", doing: "Listening to", subject: "take.mov", media: "video", doodle: "sound" })
    expect(said(bash("hyperframes transcribe $S/audio.wav"))).toBe("Listened to what's said")
  })

  it("names the footage a working copy came from", () => {
    expect(said(bash("ffmpeg -i $S/take.wav -af silencedetect=noise=-35dB:d=0.4 -f null - 2>&1 | grep silence"))).toBe(
      "Found the pauses in take.mov"
    )
    // A name that short would turn up inside other words.
    expect(said(bash("ffmpeg -i $S/a_b.wav -af silencedetect=n=-30dB -f null -"))).toBe("Found the pauses")
  })

  it("counts the files when a command is about several", () => {
    expect(said(bash('for f in assets/take.mov "assets/Street food.mp4"; do ffprobe -v error "$f"; done'))).toBe(
      "Looked over 2 files"
    )
  })

  it("tells looking at frames from making something", () => {
    expect(said(bash("ffmpeg -ss 3 -i assets/take.mov -frames:v 1 $S/f1.jpg"))).toBe("Looked at frames from take.mov")
    expect(said(bash("ffmpeg -i assets/take.mov -vn -ac 1 generated/take.wav"))).toBe("Took the sound from take.mov")
    expect(said(bash("ffmpeg -i assets/take.mov -vf scale=1280:-2 generated/take-small.mp4"))).toBe(
      "Made a new copy of take.mov"
    )
  })

  it("hears the agent's own task list as planning", () => {
    expect(describe(tool("TaskCreate", { subject: "Cut dead air" }), around).kind).toBe("plan")
    expect(describe(tool("TaskUpdate", { taskId: "1" }), around).kind).toBe("plan")
  })

  it("knows the composition's own tools", () => {
    expect(said(bash("hyperframes snapshot --at 2.5 --out $S/s.png"))).toBe("Checked how it looks")
    expect(said(bash("cd . && hyperframes lint 2>&1 | tail -20"))).toBe("Checked the edit for mistakes")
    expect(said(bash("hyperframes timeline --json"))).toBe("Looked at the timeline")
  })

  it("sees a script that rewrites the composition as a change to the edit", () => {
    const script = `python3 - <<'EOF'\np='index.html'\ns=open(p).read()\ns=s.replace('a','b')\nopen(p,'w').write(s)\nEOF\nhyperframes lint`
    expect(describe(bash(script), around)).toMatchObject({ kind: "edit", done: "Changed the edit", doodle: "scissors" })
    expect(said(bash("sed -i '' 's/2.5/3/' index.html"))).toBe("Changed the edit")
    expect(said(bash("cat > compositions/captions.html <<'EOF'\n<div></div>\nEOF"))).toBe("Wrote the captions")
    expect(said(bash("cat > compositions/lower-third.html <<'EOF'\n<div></div>\nEOF"))).toBe("Built lower third")
  })

  it("does not take reading the composition for changing it", () => {
    expect(said(bash("cat index.html 2>/dev/null | head -50"))).toBe("Looked over the edit")
    expect(said(bash("grep -n 'data-start' index.html"))).toBe("Looked over the edit")
    expect(said(bash("ls -la assets generated"))).toBe("Looked through the project")
  })

  it("reads the guide", () => {
    expect(said(bash("cat /Applications/Chop.app/agent-plugin/skills/video/references/captions.md"))).toBe(
      "Read up on captions"
    )
    expect(said(tool("Read", { file_path: "/Applications/Chop.app/agent-plugin/skills/video/SKILL.md" }))).toBe(
      "Read the guide"
    )
    expect(said(tool("Skill", { skill: "chop:video" }))).toBe("Read the guide for video")
  })

  it("uses what the agent says a command is for when it cannot tell", () => {
    expect(said(bash("node scripts/build-waveform.mjs", "Drawing the waveform"))).toBe("Drawing the waveform")
    expect(said(bash("node scripts/build-waveform.mjs"))).toBe("Ran a command")
  })

  it("describes files by what they are to the video", () => {
    expect(said(tool("Read", { file_path: `${project}/index.html` }))).toBe("Looked over the edit")
    expect(said(tool("Edit", { file_path: `${project}/index.html` }))).toBe("Changed the edit")
    expect(said(tool("Write", { file_path: `${project}/compositions/intro.html` }))).toBe("Built intro")
    expect(said(tool("Edit", { file_path: `${project}/compositions/intro.html` }))).toBe("Reworked intro")
    expect(said(tool("Read", { file_path: `${project}/assets/logo.png` }))).toBe("Looked at logo.png")
    expect(said(tool("Read", { file_path: "/tmp/scratch/take_sheet.jpg" }))).toBe("Looked at frames from take.mov")
    expect(said(tool("Read", { file_path: "/tmp/scratch/sheet.jpg" }))).toBe("Looked at frames")
    expect(said(tool("Read", { file_path: `${project}/notes.md` }))).toBe("Read notes.md")
    expect(said(tool("mcp__chop__seek", { time: 1.5 }))).toBe("Moved the playhead to 1.5s")
  })
})

suite("group", () => {
  it("gathers each run of work between messages into one block", () => {
    const items: ThreadItem[] = [
      { id: "u1", kind: "user", text: "Cut the pauses", context: null, at: 0 },
      thought("Let me listen first."),
      bash("hyperframes transcribe assets/take.mov"),
      { id: "a1", kind: "assistant", text: "Found four pauses.", streaming: false },
      tool("Edit", { file_path: `${project}/index.html` }),
      { id: "e1", kind: "turn", seconds: 40, stopped: false },
    ]
    const groups = group(items)
    expect(groups.map((entry) => entry.type)).toEqual(["item", "activity", "item", "activity", "item"])
    expect(groups[1]).toMatchObject({ type: "activity", id: `activity-${items[1]!.id}` })
    expect(groups[1]!.type === "activity" && groups[1]!.items.length).toBe(2)
  })
})

suite("steps", () => {
  it("folds the same work done several times into one step", () => {
    const all = steps(
      [
        bash("hyperframes snapshot --at 1"),
        bash("hyperframes snapshot --at 4"),
        bash("hyperframes snapshot --at 9", undefined, "running"),
        tool("Edit", { file_path: `${project}/index.html` }),
      ],
      around
    )
    expect(all.map((step) => [step.work.kind, step.items.length, step.running])).toEqual([
      ["look", 3, true],
      ["edit", 1, false],
    ])
  })

  it("keeps thoughts as steps of their own and drops empty ones", () => {
    const all = steps([thought(""), thought("The pauses are at 3.2s and 8.1s. I'll cut both."), thought("", true)], around)
    expect(all.map((step) => step.work.done)).toEqual(["The pauses are at 3.2s and 8.1s.", "Thought it through"])
    expect(all[1]!.running).toBe(true)
  })

  it("marks a step failed only when every try at it failed", () => {
    const all = steps([bash("hyperframes lint", undefined, "error"), bash("hyperframes lint")], around)
    expect(all).toHaveLength(1)
    expect(all[0]!.failed).toBe(false)
    expect(steps([bash("hyperframes lint", undefined, "error")], around)[0]!.failed).toBe(true)
  })

  it("does not call a command failed for only ending on a non-zero status", () => {
    const grep = { ...bash("grep -c silence log.txt", undefined, "error"), result: "Exit code 1" }
    expect(steps([grep], around)[0]!.failed).toBe(false)
  })
})

suite("summing up", () => {
  const all = steps(
    [
      tool("Skill", { skill: "chop:video" }),
      tool("mcp__chop__list_media"),
      bash("hyperframes transcribe assets/take.mov"),
      thought("Four pauses worth cutting."),
      bash("ffmpeg -i assets/take.mov -af silencedetect=n=-30dB -f null -"),
      tool("Read", { file_path: `${project}/index.html` }),
      tool("Edit", { file_path: `${project}/index.html` }),
      bash("hyperframes lint"),
      bash("hyperframes snapshot --at 2"),
    ],
    around
  )

  it("says what a block came to in the order it happened", () => {
    expect(sentence(all)).toBe("Listened to take.mov, found the pauses and changed the edit")
    expect(highlights(all).map((step) => step.work.kind)).toEqual(["listen", "pauses", "edit"])
    expect(sentence(all, 1)).toBe("Changed the edit")
  })

  it("has something to say about thinking alone, and about nothing working", () => {
    expect(sentence(steps([thought("Hm.")], around))).toBe("Thought it through")
    expect(sentence(steps([bash("hyperframes lint", undefined, "error")], around))).toBe("Tried something that didn't work")
  })

  it("finds what is going on now and what was last thought", () => {
    const items = [thought("First the transcript. Then the cuts."), bash("hyperframes transcribe assets/take.mov", undefined, "running")]
    expect(current(steps(items, around))?.work.kind).toBe("listen")
    expect(current(all)).toBeNull()
    expect(latestThought(items)).toBe("First the transcript.")
  })
})

suite("gist", () => {
  it("takes the first sentence and keeps it to a line", () => {
    expect(gist("**Plan:** cut at 3.2s. Then check.")).toBe("Plan: cut at 3.2s.")
    expect(gist("Ok. Now the real work begins here")).toBe("Ok. Now the real work begins here")
    expect(gist("x".repeat(300)).length).toBe(140)
  })
})
