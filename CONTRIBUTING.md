# Contributing to Chop

Thanks for helping. Everyone can open a pull request. Reed maintains Chop and decides what goes in, so a PR may be closed even if it is good work.

## Before you start

- **Small fixes:** open a PR.
- **Features, redesigns, new platforms and new dependencies:** [open an issue](https://github.com/ReedG20/chop/issues/new/choose) and wait for a yes. It saves you from building something that won’t be merged.
- **Security problems:** report them [privately](SECURITY.md).

Search open issues and PRs first. A comment on an existing one helps more than a duplicate.

## Pull requests

1. Follow [Build from source](README.md#build-from-source). You need a Mac to run the app.
2. Branch from `staging` and open your PR against `staging`. Only maintainers merge `staging` into `main`, which releases Chop.
3. Make one change per PR and keep unrelated edits out.
4. Run the checks:

   ```sh
   bun run lint
   bun run typecheck
   bun run test:desktop
   ```

5. Say what changed and how you tested it. For anything visible, include a screenshot or recording in light and dark.
6. Agree to the [contributor license agreement](CLA.md) by ticking its box in the PR.

AI-written code is welcome. You must have read it, run it and be able to explain it. [AGENTS.md](AGENTS.md) has the conventions your agent should follow.

Changes to `.github`, packaging, signing, updates or dependencies get extra review.

## Community and cloud features

The editor works without a backend. To work on Community, connect your own Convex development deployment as described in the README. Don’t test against the production service.

## Making your own version

You’re free to fork Chop under the [license](LICENSE). Before you share a build, change the name, icon, bundle ID, update feed in `apps/desktop/updates.cjs` and Convex URL in `apps/desktop/package-mac.mjs`. See [TRADEMARK.md](TRADEMARK.md).
