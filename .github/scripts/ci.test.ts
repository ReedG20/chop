import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"

const workflow = (name: string) =>
  Bun.YAML.parse(readFileSync(`.github/workflows/${name}.yml`, "utf8"))
const ci = workflow("ci")
const release = workflow("release")

test("CI records the PR number and tested base from GitHub in the run name", () => {
  expect(ci["run-name"]).toContain(
    "format('Verify PR #{0} into {1} at {2}', github.event.number, github.base_ref, github.event.pull_request.base.sha)"
  )
})

test("feature PRs get one Linux check and staging pushes do no work", () => {
  expect(ci.on.pull_request.branches).toEqual(["staging", "main"])
  expect(ci.on).toHaveProperty("workflow_dispatch")
  expect(ci.on).not.toHaveProperty("push")
  expect(Object.keys(ci.jobs)).toEqual(["verify"])
  const job = ci.jobs.verify
  expect(job["runs-on"]).toBe(
    "${{ github.base_ref == 'staging' && 'ubuntu-24.04' || 'macos-26' }}"
  )
  const commands = (os: string) =>
    job.steps
      .filter((step) => !step.if || step.if === `runner.os == '${os}'`)
      .map((step) => step.run)
      .join("\n")
  const linux = commands("Linux")
  expect(linux).toContain("bun run lint")
  expect(linux).toContain("bun run typecheck")
  expect(linux).toContain("bun run test:unit")
  const mac = commands("macOS")
  for (const command of ["package:mac", "test:desktop"]) {
    expect(linux).not.toContain(command)
    expect(mac).toContain(command)
  }
})

test("only main pushes can enter the signing environment after release planning", () => {
  expect(release.on).toEqual({ push: { branches: ["main"] } })
  expect(ci.jobs.verify.environment).toBeUndefined()
  expect(release.jobs.plan.environment).toBeUndefined()
  expect(release.jobs.release).toMatchObject({
    needs: "plan",
    if: "needs.plan.outputs.version != ''",
    environment: "mac-release",
  })
})

test("no workflow gives pull requests secrets or write access", () => {
  for (const name of readdirSync(".github/workflows")) {
    const text = readFileSync(".github/workflows/" + name, "utf8")
    expect(text).not.toContain("pull_request_target")
    expect(text).not.toContain("workflow_run")
    if (!Bun.YAML.parse(text).on.pull_request) continue
    expect(text).not.toContain("secrets.")
    expect(text).not.toMatch(/: write/)
  }
})
