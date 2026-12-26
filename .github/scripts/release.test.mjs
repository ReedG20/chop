import assert from "node:assert/strict"
import test from "node:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { manifest, asset } from "../../apps/desktop/updates.cjs"
import { nextVersion, plan, verifyAssets } from "./release.mjs"

const pr = {
  number: 42,
  head: {
    ref: "staging",
    sha: "candidate",
    repo: { full_name: "ReedG20/chop" },
  },
  base: { ref: "main", sha: "base" },
  merge_commit_sha: "promotion",
  merged_at: "2026-12-22",
}
const input = {
  sha: "promotion",
  main: { sha: "promotion", parents: [pr.base, pr.head] },
  ciRuns: (head) => {
    assert.equal(head, pr.head.sha)
    return [{ conclusion: "success", pull_requests: [pr] }]
  },
  pulls: [pr],
  latest: { tag_name: "v0.1.0", target_commitish: "previous" },
  requested: "0.1.0",
}

test("promoting staging increments the last release or honors an explicit bump", () => {
  assert.equal(plan(input), "0.1.1")
  assert.equal(nextVersion("0.1.9", "0.1.0"), "0.1.10")
  assert.equal(nextVersion("0.1.10", "0.2.0"), "0.2.0")
  assert.equal(nextVersion("0.2.3", "1.0.0"), "1.0.0")
  assert.throws(() => nextVersion("0.1.0", "0.2.0-rc1"))
  assert.throws(() => plan({ ...input, latest: { tag_name: "preview" } }))
})

test("stale jobs and reruns after publication cannot ship another patch", () => {
  assert.equal(plan({ ...input, main: { sha: "newer" } }), null)
  assert.equal(
    plan({
      ...input,
      latest: { ...input.latest, target_commitish: input.sha },
    }),
    null
  )
})

test("only successful CI for the merged promotion can authorize a release", () => {
  const success = { conclusion: "success", pull_requests: [pr] }
  const check = (...runs) => plan({ ...input, ciRuns: () => runs })
  assert.throws(() => check(), /successful CI/)
  for (const conclusion of ["failure", "cancelled", "skipped", null])
    assert.throws(
      () => check({ ...success, conclusion }, success),
      /successful CI/
    )
  for (const change of [
    { number: 43 },
    { base: { ...pr.base, sha: "other" } },
    { head: { ...pr.head, sha: "other" } },
  ]) {
    assert.throws(
      () => check({ ...success, pull_requests: [{ ...pr, ...change }] }),
      /successful CI/
    )
  }
  for (const parents of [[pr.base], [pr.base, { sha: "other" }]])
    assert.throws(
      () => plan({ ...input, main: { ...input.main, parents } }),
      /merge commit/
    )
})

test("a merged PR with an empty association still requires the exact CI run", () => {
  const run = {
    event: "pull_request",
    head_repository: pr.head.repo,
    head_branch: pr.head.ref,
    head_sha: pr.head.sha,
    display_title: "Verify PR #42 into main at base",
    conclusion: "success",
    pull_requests: [],
  }
  const check = (change) =>
    plan({ ...input, ciRuns: () => [{ ...run, ...change }] })
  assert.equal(check({}), "0.1.1")
  for (const change of [
    { event: "workflow_dispatch" },
    { head_repository: { full_name: "fork/chop" } },
    { head_branch: "feature" },
    { head_sha: "other" },
    { display_title: "Verify PR #41 into main at base" },
    { display_title: "Verify PR #42 into staging at base" },
    { display_title: "Verify PR #42 into main at old" },
    { display_title: "Release Chop" },
    { conclusion: "failure" },
    { pull_requests: [{ ...pr, number: 41 }] },
  ])
    assert.throws(() => check(change), /successful CI/)
})

test("refuse direct pushes, other branches, forks, closed PRs and mismatched commits", () => {
  assert.throws(() => plan({ ...input, pulls: [] }))
  for (const change of [
    { head: { ...pr.head, ref: "feature" } },
    { head: { ref: "staging", repo: { full_name: "fork/chop" } } },
    { base: { ref: "staging" } },
    { merged_at: null },
    { merge_commit_sha: "different" },
  ])
    assert.throws(() => plan({ ...input, pulls: [{ ...pr, ...change }] }))
})

test("the archive, updater feed and checksum must describe one release", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "chop-release-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bytes = Buffer.from("test archive")
  const hash = createHash("sha256").update(bytes).digest("hex")
  const version = plan(input)
  const feed = manifest(version, hash, bytes.length)
  const write = (file, data) => writeFileSync(join(dir, file), data)
  write(asset, bytes)
  const installer = "Chop-mac-arm64.dmg"
  const dmg = Buffer.from("test installer")
  const installerHash = createHash("sha256").update(dmg).digest("hex")
  write(installer, dmg)
  write(
    "SHA256SUMS",
    hash + "  " + asset + "\n" + installerHash + "  " + installer + "\n"
  )
  write("releases.json", JSON.stringify(feed))
  verifyAssets(dir, version)
  assert.throws(() => verifyAssets(dir, "0.1.2"))
  write(installer, "bad installer!")
  assert.throws(() => verifyAssets(dir, version))
  write(installer, dmg)
  write(asset, "bad archive!")
  assert.throws(() => verifyAssets(dir, version))
  write(asset, bytes)
  feed.releases[0].updateTo.url = "https://example.org/other.zip"
  write("releases.json", JSON.stringify(feed))
  assert.throws(() => verifyAssets(dir, version))
})
