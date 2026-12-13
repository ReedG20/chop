import { defineConfig } from "@playwright/test"

/**
 * End-to-end tests drive the built app (`electron-vite build` first; the
 * `test:e2e` script does both). Every test gets its own throwaway profile and
 * projects folder, so nothing touches ~/Movies/Chop or the real settings.
 *
 * Tests that talk to Claude Code are opt-in: CHOP_E2E_AGENT=1.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/media.ts",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 2,
  retries: 0,
  reporter: [["list"]],
  outputDir: "./e2e/.results",
})
