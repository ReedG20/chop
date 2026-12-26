# Releasing Chop

## Ship an update

1. Open feature PRs against `staging`. The required `verify` check runs lint, type checks, unit tests and workflow tests on Linux. Merging into `staging` does not start a second run.
2. When the batch is ready, [compare staging with main](https://github.com/ReedG20/chop/compare/main...staging?expand=1). Review the entire diff, especially changes to the build, dependencies and workflows. On this PR, `verify` runs the full suite on macOS, including the desktop, audio, media download, MP4 export and packaging checks. After it passes, use **Create a merge commit**. Keep both branches.
3. Follow [Release](https://github.com/ReedG20/chop/actions/workflows/release.yml) on `main`. It confirms the two parents of the merge match a successful staging promotion in CI, then signs for Apple silicon, notarizes, staples, verifies the installer DMG and updater ZIP and tests startup before publishing the [GitHub Release](https://github.com/ReedG20/chop-releases/releases). It does not repeat the full test suite.

The next version is the latest published patch plus one. To set a higher version such as 0.2.0, raise the version in [the desktop package](../apps/desktop/package.json) on staging. The workflow passes the chosen version to the packager without committing changes back to either branch. The source tag points to the exact merge commit. The matching tag in the separate downloads repository contains no app source. Its latest stable release is the authoritative shipped version. Installed copies of Chop check that repository for updates, so never rename, delete or make it private, and never push source there. The original 0.1.0 installer uses the old private feed and requires one manual upgrade from trychop.dev.

If a job fails before publication, correct external issues and rerun that main push from Actions, or ship a fix through staging. The manual CI button only runs tests. Superseded commits and already published merges are skipped. An existing tag or a partial draft requires inspection before retrying. Never replace a published archive. Check the download at [trychop.dev](https://trychop.dev) and test the update from the previous version in Applications. Website and Convex deploys are separate.

## Run the full suite early

Use **Run workflow** in [CI](https://github.com/ReedG20/chop/actions/workflows/ci.yml) on the branch you want to check. This runs the same full suite as a promotion PR without signing credentials or publication. CI packages the app once, mounts the DMG offscreen to verify the app signature, background and Applications shortcut, verifies the extracted ZIP and runs the hidden Electron suite against that copy. Setting `CHOP_APP` locally selects an existing executable and skips the desktop build.

The package builds standalone media tools from pinned, checksum-verified sources. The local native build cache is under `apps/desktop/node_modules/.cache/chop-media`. Signed releases always rebuild it. Ship the media licenses, corresponding sources and build script inside the app in both archives. Review any changes to the bundled codecs and third-party licenses before distribution.

## Signing access

The [mac-release environment](https://github.com/ReedG20/chop/settings/environments) must allow only the branch `main` and require a maintainer’s approval before each run. Its four signing secrets are `MAC_CERTIFICATE_P12` (base64-encoded, encrypted Developer ID Application identity), `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID` and `APPLE_APP_PASSWORD` (dedicated app-specific password for notarization). Rotate them there. The disposable signing keychain is removed before testing the signed app. Never put these secrets in repository-wide variables or PR workflows. The signing team is checked by the workflow and signing script.

The environment also holds `CHOP_RELEASES_TOKEN`, a fine-grained GitHub token restricted to **ReedG20/chop-releases** with Contents read and write. Renew it before expiry. Only the publish step receives it. GitHub’s built-in workflow token reads the source repository, checks the promotion run and creates the source tag.

The remaining instructions cover local verification and manual recovery.

## Prepare a release Mac

1. Use Apple silicon, Xcode 26 or later, Bun 1.4.4, Node.js 24 with headers, uv, CMake and pkg-config. Sign in to GitHub and Convex.
2. In Xcode → Settings → Apple Accounts, select the paid team and open Manage Certificates. The Account Holder can create a [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/). For an existing identity, import its certificate and private key into the login keychain. Run `security find-identity -v -p codesigning` to verify it. If there are multiple identities, set `CHOP_SIGN_IDENTITY` to the exact certificate name. Keep the same bundle ID and signing team across releases.
3. Run `xcrun notarytool store-credentials Chop` and follow Apple’s interactive prompts. Use an app-specific password or App Store Connect API key. A different saved profile can be selected via `CHOP_NOTARY_PROFILE`. Keep credentials out of environment files, tickets, builds and Git.

## Test the candidate

Use a clean checkout of the intended release commit. Bump the stable version in apps/desktop/package.json before tagging. Verify that the version is newer than the last release.

```sh
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun run package:mac
export CHOP_APP="$PWD/release/Chop-darwin-arm64/Chop.app/Contents/MacOS/Chop"
export PATH="$(dirname "$CHOP_APP")/../Resources/app/media/bin:$PATH"
CHOP_TEST_MANAGED_BROWSER=1 CHOP_RENDER_TEST=1 CHOP_DOWNLOAD_TEST=1 bun run test:desktop
```

If Community changed, follow the development connection instructions in the README. Run `CHOP_COMMUNITY_TEST=1 bun run test:desktop` against the dev deployment. The two temporary accounts remain in dev. Confirm that the production schema change is compatible with older clients and inspect the deploy target before approving it.

```sh
cd apps/desktop
bunx convex deploy --dry-run
bunx convex deploy
bunx convex run --prod auth:isAuthenticated '{}'
bunx convex run --prod community:feed '{"search":"","order":"newest","paginationOpts":{"numItems":1,"cursor":null}}'
cd ../..
```

The production project is chop-community, deployment judicious-kiwi-541. Mac packaging pins the public URL. No auth secrets belong in the desktop bundle. Inspect dailyExports in the Convex dashboard for approximate export counts (enabled by default, with an opt-out). The mutation is public and rate-limited globally. Counts can be dropped or spoofed and are unsuitable for billing.

## Manual recovery only

`bun run package:mac` is for local checks only. Use the following command for the public artifact. It requires a valid identity and notary profile, signs with hardened runtime, notarizes, staples, verifies the ticket and runs Gatekeeper assessment before creating the ZIP and update metadata. The packager uses uvx to run dmgbuild without Finder automation. It signs, notarizes and staples the disk image separately and hashes both final files.

```sh
bun run release:mac
tag=v$(node -p 'require("./apps/desktop/package.json").version')
dir="release/$tag"
(cd "$dir" && shasum -a 256 -c SHA256SUMS)
CHOP_APP="$PWD/$dir/Chop-darwin-arm64/Chop.app/Contents/MacOS/Chop" CHOP_RENDER_TEST=1 CHOP_DOWNLOAD_TEST=1 bun run test:desktop
```

Check a fresh install on a clean Mac, including missing tools, Community, MP4 export, quitting and reopening a draft. Test the oldest supported OS. From the reviewed commit already on GitHub, stage a draft with all four artifacts.

```sh
# Verify an existing source tag points to HEAD or create it once.
git tag "$tag" HEAD
git push origin "refs/tags/$tag"
gh release create "$tag" --repo ReedG20/chop-releases --draft --title "Chop ${tag#v}" --notes "Chop for Apple silicon, macOS 14 or later." \
  "$dir/Chop-mac-arm64.dmg" "$dir/Chop-mac-arm64.zip" "$dir/releases.json" "$dir/SHA256SUMS"
```

Review the notes and attachments before publishing as the latest stable release. Both Get Chop buttons check the latest stable GitHub release when opened. The site requires the expected ZIP and feed names. It serves the DMG when present and falls back to the ZIP for earlier releases. It does not verify signing itself. Verify the live download against SHA256SUMS and check the stapled ticket on the extracted app. Never replace the bytes under a published version.

[Electron’s macOS updater](https://www.electronjs.org/docs/latest/api/auto-updater) reads releases.json from the latest GitHub release on launch and via **Chop → Check for Updates**. A downloaded update applies at normal quit. Test from a previous signed version in Applications, then reopen and verify the version and saved library. For a broken release, return the latest designation to a known good release and ship the fix with a higher version. Installed clients should never need a downgrade.
