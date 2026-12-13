import { describe, expect, it } from "vitest"

import { exitCode, permissionTitle, summarizeTool } from "./tools"

const project = "/Users/sam/Movies/Chop/Night Market"

describe("summarizeTool", () => {
  it("names files relative to the project", () => {
    expect(summarizeTool("Read", { file_path: `${project}/index.html` }, project).target).toBe("index.html")
    expect(summarizeTool("Read", { file_path: `${project}/scenes/intro.html` }, project).target).toBe(
      "scenes/intro.html"
    )
  })

  it("sees through the /private prefix macOS adds to resolved paths", () => {
    const temp = "/var/folders/x/T/Night Market"
    expect(summarizeTool("Edit", { file_path: `/private${temp}/index.html` }, temp).target).toBe("index.html")
  })

  it("shortens paths outside the project", () => {
    expect(summarizeTool("Read", { file_path: "/Users/sam/Desktop/logo.png" }, project).target).toBe(
      "~/Desktop/logo.png"
    )
    expect(
      summarizeTool("Read", { file_path: "/Applications/Chop.app/agent-plugin/skills/video/SKILL.md" }, project).target
    ).toBe("skills/video/SKILL.md")
  })

  it("shows only the lines an edit changes", () => {
    const summary = summarizeTool(
      "Edit",
      {
        file_path: `${project}/index.html`,
        old_string: "<div>\n  <h1>Hello</h1>\n</div>",
        new_string: "<div>\n  <h1>Hello there</h1>\n  <p>New</p>\n</div>",
      },
      project
    )
    expect(summary.done).toBe("Edited")
    expect(summary.detail).toBe("-   <h1>Hello</h1>\n+   <h1>Hello there</h1>\n+   <p>New</p>")
  })

  it("prefers a command's description to the command", () => {
    const described = summarizeTool("Bash", { command: "hyperframes lint .", description: "Check the composition" }, project)
    expect([described.target, described.code, described.detail]).toEqual(["Check the composition", false, "hyperframes lint ."])
    const bare = summarizeTool("Bash", { command: "ls assets" }, project)
    expect([bare.target, bare.code, bare.detail]).toEqual(["ls assets", true, null])
  })

  it("describes Chop's own tools in plain words", () => {
    expect(summarizeTool("mcp__chop__seek", { time: 1.5 }, project)).toMatchObject({
      done: "Moved the playhead",
      target: "to 1.5s",
    })
    expect(summarizeTool("mcp__chop__select_clips", { ids: ["a"] }, project).target).toBe("1 clip")
    expect(summarizeTool("Skill", { skill: "chop:video" }, project)).toMatchObject({
      done: "Read the guide for",
      target: "video",
    })
    expect(summarizeTool("AskUserQuestion", {}, project).doing).toBe("Asking you")
    expect(summarizeTool("TaskCreate", { subject: "Cut dead air" }, project).done).toBe("Updated its plan")
    expect(summarizeTool("TaskStop", { task_id: "b1" }, project).done).toBe("Stopped a command")
  })

  it("still says something about tools it has never heard of", () => {
    expect(summarizeTool("mcp__figma__get_file", {}, project).target).toBe("get file (figma)")
    expect(summarizeTool("Mystery", {}, project)).toMatchObject({ doing: "Using", target: "Mystery" })
  })
})

describe("permissionTitle", () => {
  it("says what is being asked in the person's terms", () => {
    expect(permissionTitle("Bash")).toBe("Chop wants to run a command")
    expect(permissionTitle("Edit")).toBe("Chop wants to edit a file")
    expect(permissionTitle("WebFetch")).toBe("Chop wants to go online")
    expect(permissionTitle("mcp__figma__get_file")).toBe("Chop wants to use figma / get_file")
  })
})

describe("exitCode", () => {
  it("reads the status a shell command ended with", () => {
    expect(exitCode("Bash", "Exit code 1\n/opt/homebrew/bin/ffmpeg\nwhisper not found")).toBe(1)
    expect(exitCode("Bash", "Exit code 127")).toBe(127)
  })

  it("leaves real failures alone", () => {
    expect(exitCode("Bash", "Command timed out after 2m")).toBeNull()
    expect(exitCode("Edit", "Exit code 1\nString to replace not found")).toBeNull()
    expect(exitCode("Bash", null)).toBeNull()
  })
})
