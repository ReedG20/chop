# Chop

Chop is an agentic video editor for the Mac. You describe the video, an agent
builds it on a real timeline, and you fine-tune the result by hand.

- **Free and open source.** MIT licensed.
- **Local.** Projects are plain folders on your disk. There is no Chop account and no Chop server.
- **Your own agent.** Chop drives the Claude Code that is already installed and signed in on your Mac, so it uses the subscription you already have.

A project opens as a conversation. The preview comes in beside it once there is
something to watch, and the timeline stays folded under the preview until you
want to work by hand. Chat, Watch and Edit in the title bar switch between the
three at any time.

The project's media (the footage, sound and pictures the video is made from) is
behind the Media button next to the project's name. A file you attach to a
message with + is only for Chop to look at, such as a reference image or a
script, and stays out of the media.

Video is composed and rendered with [HyperFrames](https://github.com/heygen-com/hyperframes):
a project is an HTML file, and the timeline is a view of it.

## Requirements

- macOS, with [Bun](https://bun.sh) 1.4 to build from source
- [Claude Code](https://claude.com/claude-code), installed and signed in (`claude` in Terminal). Chop finds it on its own.
- [FFmpeg](https://ffmpeg.org) for thumbnails, waveforms and export: `brew install ffmpeg`

Chop says so in the app when either tool is missing; editing by hand works without Claude Code.

## Run it

```bash
bun install
bun run desktop          # the app, with hot reload
```

```bash
bun run desktop:package  # an unsigned Chop.app in apps/desktop/dist/mac-*
```

The first export downloads a headless Chrome for the renderer (HyperFrames keeps it in `~/.cache/hyperframes`).
Everything else works offline, apart from the agent itself.

## How it works

**A project is a folder.**

```
My Video/
  index.html      the composition: every clip, title and animation
  assets/         media you imported, copied in so the folder stands alone
  generated/      media made along the way, by the agent or by Chop, kept apart from yours
  .chop/          chats with the agent and cached thumbnails
```

`index.html` is the single source of truth. A clip is an element with a start, a
length and a lane:

```html
<video id="street" class="clip" src="assets/street.mp4"
       data-start="0" data-duration="6" data-track-index="0"></video>
```

**The timeline edits that file.** Moving, trimming, splitting or reordering a clip
rewrites just the attributes involved and leaves the rest of the file byte for byte
as it was, so hand-written markup, comments and formatting survive.

**So does the agent.** Chop starts Claude Code in the project folder with a skill
that teaches it the format, a `hyperframes` command for checking its work, and a
few tools for seeing what you see (the playhead, your selection, your media).
Its edits show up on the timeline as it makes them, and one Undo takes back a
whole turn.

**The preview is the real thing.** The composition plays in a sandboxed frame
served from a loopback address, driven by the same runtime the renderer uses.

## Working with Claude Code

Chop talks to Claude Code through the [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview),
pointed at your own `claude` binary rather than a bundled one. That means:

- the login and model access are the ones you already have, including an API key helper or cloud provider set in `~/.claude/settings.json`
- the rest of your setup stays out: your hooks, plugins, MCP servers, claude.ai connectors, skills and permission rules are for your own work, and a video edit gets only Chop's tools and its video skill
- Chop never sees a password or stores a token
- each chat is a normal Claude Code session in the project folder, which you could resume from Terminal

You choose how much the agent may do without asking, in the message box or in Settings:

| Setting      | What it means                                                            |
| ------------ | ------------------------------------------------------------------------ |
| Ask first    | Chop asks before every edit and command.                                 |
| Edit freely  | Chop edits the project's files on its own and asks before other commands. |
| Don't ask    | Chop does whatever the task needs.                                       |

While Chop is waiting on a question you can answer it, or just type what you want instead.

## Keyboard

| Key            | Action                          |
| -------------- | ------------------------------- |
| Space          | Play or pause (K pauses)        |
| ← →            | Step one frame (Shift: one second) |
| Home, End      | Jump to the start or the end    |
| S, ⌘B          | Split at the playhead           |
| ⌫              | Delete the selection            |
| ⌘D             | Duplicate                       |
| ⇧⌘] and ⇧⌘[    | Bring to front, send to back    |
| N, ⇧⌘S         | Snapping on or off (hold ⌥ while dragging to bypass it) |
| + − and ⌘0     | Zoom, zoom to fit (pinch or ⌘-scroll also zooms) |
| ⌘Z, ⇧⌘Z        | Undo, redo                      |
| / or ⌘L        | Jump to the message box         |
| ⌘I, ⌘E         | Import media, export            |

## Repository

```
apps/desktop           the Electron app
  src/main             projects, the preview server, export, the Claude Code session
  src/preload          the one bridge between the page and the main process
  src/renderer         the interface: chat, preview, timeline, inspector
  resources/agent-plugin   the skill Chop gives the agent
  e2e                  end-to-end tests
packages/composition   reads and surgically edits composition HTML; no DOM, no Electron
packages/ui            shared components (shadcn/ui) and the theme
apps/web               a Next.js app, reserved for a landing page
```

## Checks

```bash
bun run typecheck
bun run lint
bun run test             # unit tests
bun run test:e2e         # builds the app, then drives it with Playwright
```

The end-to-end tests launch the real app with a throwaway profile and generate their
own media with FFmpeg. Three more tests hold real conversations with Claude Code;
they use your account, so they are opt-in:

```bash
CHOP_E2E_AGENT=1 bun run test:e2e
```

To run the same tests against a packaged build, set `CHOP_E2E_APP` to its executable,
for example `apps/desktop/dist/mac-arm64/Chop.app/Contents/MacOS/Chop`.

## Licences

Chop is released under the [MIT licence](LICENSE). It builds on other people's
work under their own terms; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
