import { describe, expect, it, vi } from "vitest"

vi.mock("electron", () => ({ app: { isPackaged: false, getPath: () => "/tmp", getAppPath: () => "/tmp" } }))

const { claudeEnv, settingsDelivery, signInSettings } = await import("./env")

describe("settingsDelivery", () => {
  it("keeps settings off the command line when Claude Code can read them from the first request", () => {
    expect(settingsDelivery("2.1.327 (Claude Code)")).toBe("initialize")
    expect(settingsDelivery("2.1.346")).toBe("initialize")
    expect(settingsDelivery("2.2.0")).toBe("initialize")
    expect(settingsDelivery("3.0.1")).toBe("initialize")
  })

  it("falls back for older or unreadable versions", () => {
    expect(settingsDelivery("2.1.326")).toBe("argv")
    expect(settingsDelivery("2.0.900")).toBe("argv")
    expect(settingsDelivery("1.9.999")).toBe("argv")
    expect(settingsDelivery("")).toBe("argv")
    expect(settingsDelivery(null)).toBe("argv")
  })
})

describe("claudeEnv", () => {
  it("doesn't leak a parent Claude Code session into the child", () => {
    process.env.CLAUDECODE = "1"
    process.env.CLAUDE_CODE_ENTRYPOINT = "cli"
    const env = claudeEnv()
    expect(env.CLAUDECODE).toBeUndefined()
    expect(env.CLAUDE_CODE_ENTRYPOINT).not.toBe("cli")
    delete process.env.CLAUDECODE
    delete process.env.CLAUDE_CODE_ENTRYPOINT
  })
})

describe("signInSettings", () => {
  it("keeps only what decides how Claude Code signs in", () => {
    const picked = signInSettings({
      apiKeyHelper: "~/bin/key",
      awsAuthRefresh: "aws sso login",
      forceLoginMethod: "console",
      env: { CLAUDE_CODE_USE_BEDROCK: "1", AWS_REGION: "us-east-1", BROKEN: 3 },
      hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] },
      enabledPlugins: { "apify@apify": true },
      permissions: { allow: ["Bash(rm:*)"] },
      model: "sonnet",
    })
    expect(picked).toEqual({
      apiKeyHelper: "~/bin/key",
      awsAuthRefresh: "aws sso login",
      forceLoginMethod: "console",
      env: { CLAUDE_CODE_USE_BEDROCK: "1", AWS_REGION: "us-east-1" },
    })
  })

  it("ignores anything malformed", () => {
    expect(signInSettings(null)).toEqual({})
    expect(signInSettings("text")).toEqual({})
    expect(signInSettings({ apiKeyHelper: 4, forceLoginMethod: "anything", env: {} })).toEqual({})
  })
})
