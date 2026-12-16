# Third-party notices

Chop itself is MIT licensed (see [LICENSE](LICENSE)). It ships with, or depends
on, the following work, each under its own terms.

## HyperFrames

Composition format, preview runtime, linter and renderer.
Copyright HeyGen and the HyperFrames contributors. Apache License 2.0.
https://github.com/heygen-com/hyperframes

The agent skill in `apps/desktop/resources/agent-plugin/skills/video/references`
is adapted from HyperFrames' own authoring skill; the changes are described in
the `NOTICE.md` beside it.

## Allo

The interface typeface, by Josh Puckett. SIL Open Font License 1.1.
https://allo.joshpuckett.me

The licence travels with the font file:
`apps/desktop/src/renderer/src/assets/fonts/Allo-OFL.txt`.

## GSAP

Animation library used by compositions. Chop bundles a copy so the preview works
offline. GSAP is free to use but is **not** under an open-source licence: it is
covered by GreenSock's standard "no charge" licence.
https://gsap.com/standard-license

## p5.brush

Draws the textured pen lines of Chop's doodles (the standalone build, which
does not need p5.js). By Alejandro Campos Uribe. MIT License.
https://github.com/acamposuribe/p5.brush

Its build includes simplex-noise by Jonas Wagner, also MIT.

## Claude Agent SDK

How Chop talks to Claude Code. Copyright Anthropic PBC; see the licence in the
`@anthropic-ai/claude-agent-sdk` package. Chop does not bundle Claude Code: it
runs the copy installed on your Mac, under your own agreement with Anthropic.

## Everything else

Electron, React, Tailwind CSS, shadcn/ui, Base UI, Hugeicons, Geist Mono, parse5,
zustand, chokidar and the other packages listed in each `package.json` are used
under their respective open-source licences, which are included in their
packages under `node_modules`.
