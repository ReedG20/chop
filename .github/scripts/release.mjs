import { execFileSync } from "node:child_process"
import { appendFileSync, readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { createHash } from "node:crypto"
import assert from "node:assert/strict"

const repo = "ReedG20/chop"
const downloads = "ReedG20/chop-releases"
const zip = "Chop-mac-arm64.zip"
const dmg = "Chop-mac-arm64.dmg"
const assets = [dmg, zip, "releases.json", "SHA256SUMS"]

function parse(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw Error("Expected a stable version, got " + version)
  const numbers = version.split(".").map(Number)
  if (!numbers.every(Number.isSafeInteger)) throw Error("Invalid version")
  return numbers
}

// A deliberate package version bump wins. Otherwise advance one patch.
export function nextVersion(current, requested) {
  const previous = parse(current)
  const candidate = parse(requested)
  for (let i = 0; i < previous.length; i++) {
    if (candidate[i] > previous[i]) return requested
    if (candidate[i] < previous[i]) break
  }
  previous[2]++
  return previous.join(".")
}

export function plan({ sha, main, pulls, latest, requested, ciRuns }) {
  if (sha !== main.sha || latest.target_commitish === sha) return null
  const promotion = pulls.find(
    (pr) =>
      pr.merged_at &&
      pr.merge_commit_sha === sha &&
      pr.base.ref === "main" &&
      pr.head.ref === "staging" &&
      pr.head.repo?.full_name === repo
  )
  if (!promotion) throw Error("Only a merged staging PR may release main")
  // The full suite ran on the PR. Require that exact staging revision and
  // main base, even if someone bypassed the required check during merge.
  const [base, head] = main.parents
  if (main.parents.length !== 2 || head.sha !== promotion.head.sha)
    throw Error("Expected a staging merge commit")
  const run = ciRuns(head.sha).find((run) => {
    // GitHub can clear the PR association after merge. In that case CI's
    // event-derived run name records the PR and base, never the PR title.
    if (run.pull_requests.length === 0)
      return (
        run.event === "pull_request" &&
        run.head_repository?.full_name === repo &&
        run.head_branch === "staging" &&
        run.head_sha === head.sha &&
        run.display_title ===
          `Verify PR #${promotion.number} into main at ${base.sha}`
      )
    return run.pull_requests.some(
      (pr) =>
        pr.number === promotion.number &&
        pr.base.ref === "main" &&
        pr.base.sha === base.sha &&
        pr.head.sha === head.sha
    )
  })
  if (run?.conclusion !== "success")
    throw Error("The merged staging PR needs a successful CI run")
  if (latest.draft || latest.prerelease || !latest.tag_name.startsWith("v"))
    throw Error("Expected a stable published release")
  return nextVersion(latest.tag_name.slice(1), requested)
}

export function verifyAssets(dir, version) {
  const read = (name) => readFileSync(dir + "/" + name)
  const bytes = read(zip)
  const hash = createHash("sha256").update(bytes).digest("hex")
  const feed = JSON.parse(read("releases.json"))
  assert.equal(feed.currentRelease, version)
  const release = feed.releases.find((r) => r.version === version)
  assert.equal(release.updateTo.version, version)
  assert.equal(release.updateTo.size, bytes.length)
  assert.equal(release.updateTo.sha256, hash)
  assert.equal(
    release.updateTo.url,
    `https://github.com/${downloads}/releases/download/v${version}/${zip}`
  )
  const installerHash = createHash("sha256").update(read(dmg)).digest("hex")
  assert.equal(
    read("SHA256SUMS").toString(),
    hash + "  " + zip + "\n" + installerHash + "  " + dmg + "\n"
  )
}

function run() {
  const {
    GITHUB_EVENT_NAME,
    GITHUB_REPOSITORY,
    GITHUB_REF,
    GITHUB_SHA: sha,
    GITHUB_OUTPUT,
  } = process.env
  assert.equal(GITHUB_EVENT_NAME, "push")
  assert.equal(GITHUB_REPOSITORY, repo)
  assert.equal(GITHUB_REF, "refs/heads/main")
  assert.match(sha, /^[0-9a-f]{40}$/)
  const api = (path) =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/${repo}/${path}`], { encoding: "utf8" })
    )
  // Release tags in the public repo point only to its README. Resolve
  // their matching source tag to identify reruns of a promotion.
  const latest = JSON.parse(
    execFileSync("gh", ["api", "repos/" + downloads + "/releases/latest"], {
      encoding: "utf8",
    })
  )
  parse(latest.tag_name.slice(1))
  assert.ok(latest.tag_name.startsWith("v"))
  const sourceTag = api("git/ref/tags/" + latest.tag_name)
  assert.equal(sourceTag.object.type, "commit")
  latest.target_commitish = sourceTag.object.sha
  const version = plan({
    sha,
    main: api("commits/main"),
    ciRuns: (head) =>
      api(`actions/workflows/ci.yml/runs?event=pull_request&head_sha=${head}`)
        .workflow_runs,
    pulls: api(
      "pulls?state=closed&base=main&head=ReedG20:staging&sort=updated&direction=desc"
    ),
    latest,
    requested: JSON.parse(readFileSync("apps/desktop/package.json")).version,
  })
  if (!version) {
    console.log("Skipping superseded or already released commit")
    return
  }
  const tag = "v" + version
  const existing = api("git/matching-refs/tags/" + tag).find(
    (ref) => ref.ref === "refs/tags/" + tag
  )
  if (existing && existing.object.sha !== sha)
    throw Error("Refusing to reuse tag " + tag)
  if (process.argv[2] === "plan") {
    console.log("Planned release", tag)
    appendFileSync(GITHUB_OUTPUT, "version=" + version + "\n")
    return
  }
  assert.equal(process.argv[2], "publish")
  assert.equal(version, process.env.RELEASE_VERSION)
  const dir = "release/" + tag
  verifyAssets(dir, version)
  const token = process.env.CHOP_RELEASES_TOKEN
  assert.ok(token, "Missing CHOP_RELEASES_TOKEN in mac-release")
  if (!existing)
    execFileSync("gh", [
      "api",
      "--method",
      "POST",
      "repos/" + repo + "/git/refs",
      "-f",
      "ref=refs/tags/" + tag,
      "-f",
      "sha=" + sha,
    ])
  // Never target a source commit, generate notes from PRs or
  // upload a directory. Only these four verified files are public.
  execFileSync(
    "gh",
    [
      "release",
      "create",
      tag,
      "--repo",
      downloads,
      "--latest",
      "--title",
      "Chop " + version + " for Mac",
      "--notes",
      `Download **${dmg}** for Apple silicon and macOS 14 or later. Open the disk image, drag Chop to Applications, then launch it from there. [Get started](https://trychop.dev/#faq)`,
      ...assets.map((name) => dir + "/" + name),
    ],
    { stdio: "inherit", env: { ...process.env, GH_TOKEN: token } }
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run()
