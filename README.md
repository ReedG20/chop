# Chop

A free, open source video editor for Mac. Drop in your footage, say what you want, and get back a finished cut you can still edit. Chop runs the Claude Code or Codex CLI you already have, on your Mac, with your own plan.

[Download for Mac](https://trychop.dev) · [User guide](docs/guide.md) · [Report a bug](https://github.com/ReedG20/chop/issues/new/choose) · [Contribute](CONTRIBUTING.md)

![Chop: make videos with your Claude or Codex subscription](docs/chop.jpg)

- **Edit by asking.** Describe a change, or comment on a frame or a range of the timeline.
- **Edit by hand.** Trim, split, move and restyle the same cut in a full timeline editor.
- **Reuse a look.** Save your best edits as styles and apply them to the next video.
- **Keep your files.** Projects, footage and drafts live in folders on your Mac.

## Get Chop

[Get Chop for Mac](https://trychop.dev) checks GitHub for the latest stable Apple silicon build. The packaged app targets macOS 14 or later. Open the disk image and drag Chop to Applications. Launch it from there, then eject the disk image. Signed releases check for updates on launch and apply them on normal quit.

On the welcome screen, choose **Open sample project** to add a six-second video to your library with editable layers, audio and a palette reference. You can try it without an agent or a Chop account.

Choose **Set up Chop** to select Codex or Claude Code. Chop shows only the next step for your agent, either installing the CLI or signing in. You can skip setup, come back from **Help → Welcome to Chop**, or use **⌘K → Set up Chop** while working on a draft. Your agent needs a separate sign-in. Chop accounts are optional and only used for Community.

Chop includes the media tools for importing, editing and downloading clips. No Homebrew or separate Python installation is needed. The first MP4 export uses Google Chrome if available or downloads a private renderer. The first local transcription downloads the English speech model (488 MB). Both downloads are cached on this Mac.

### Windows and Linux

The official download is for Mac. This source tree also runs on 64-bit Windows and Linux, but there are no official builds for either. [Build your own](#package-for-windows-or-linux). The editor, agents, exports and downloads work the same way, with these differences:

- Shortcuts use Ctrl where a Mac uses ⌘, and Alt where it uses ⌥.
- Settings and media details open in Chop’s own controls instead of native Mac ones, without the glass effects.
- Community is off unless you build with your own backend. **My styles** works without it.
- Nothing checks for updates. Install a newer build over the old one.
- Videos live in the `Chop` folder inside your Videos folder. Uninstalling keeps that folder, your drafts and your settings.

## Build from source

Install Bun, Node.js 22.19+ and FFmpeg (including ffprobe). On a Mac you also need Node’s development headers and Xcode 26 or later. The Mac build compiles a SwiftUI Settings window and an AppKit popover for editing project media. Windows and Linux skip that step.

```sh
git clone https://github.com/ReedG20/chop.git
cd chop
bun install --frozen-lockfile
bun run dev
```

For a production build run `bun run build` and `bun run start`. Restart Electron after changing the main process or preload.

For development builds, HyperFrames can download its renderer on first export. For link downloads install yt-dlp or use `bun run --cwd apps/desktop setup:downloads` with uv and Python 3.11+. Some sites also require Node.js or restrict downloads.

On macOS, `bun run package:mac` builds an app, a drag-to-Applications DMG and an updater ZIP for the current architecture in `release/`. Packaging also requires uv, CMake and pkg-config. The app bundles FFmpeg, FFprobe, whisper-cli, yt-dlp and an isolated Python runtime. The agent CLIs stay external. See `Chop.app/Contents/Resources/app/media/sources` for the corresponding FFmpeg, x264 and whisper.cpp source archives, licenses and build script. Local packages are ad hoc signed. See [Releasing Chop](docs/releasing.md) for Developer ID signing, notarization and publishing.

### Package for Windows or Linux

Each command runs on its own system, targets x64 and writes to `release/`. Nothing is signed or published. Both need [uv](https://docs.astral.sh/uv/).

| Command | Run it on | Output |
| --- | --- | --- |
| `bun run package:win` | Windows with WSL | `-setup.exe` installer and `Chop-win32-x64/` |
| `bun run package:linux` | Linux or WSL | `.deb`, `.pkg.tar.zst` for pacman, `.AppImage` and `Chop-linux-x64/` |

The first run builds FFmpeg, FFprobe and whisper-cli from the same pinned sources as the Mac app and caches them. On Windows that happens inside your default WSL distribution. On Ubuntu, install the tools it needs with:

```sh
sudo apt install build-essential nasm cmake pkg-config zlib1g-dev curl xz-utils
# Only for the Windows package:
sudo apt install gcc-mingw-w64-x86-64-posix g++-mingw-w64-x86-64-posix libz-mingw-w64-dev
```

The pacman package also needs `libarchive-tools` and `zstd`. In WSL, clone into your Linux home folder rather than `/mnt/c`, so the two systems don’t share `node_modules`.

**Windows.** The installer is for your account only, asks where to install and needs no administrator. It isn’t code signed, so SmartScreen may say “Windows protected your PC”. For a build you made or trust, choose **More info**, then **Run anyway**.

**Linux.** Install the package with `sudo apt install ./Chop-*.deb` or `sudo pacman -U Chop-*.pkg.tar.zst`. Both set up Chromium’s sandbox, including on Ubuntu 23.10 and later, which restrict it by default. The AppImage can’t do that, so it stops with a message on systems that block unprivileged user namespaces. The packages need the glibc version of the system that built them or later. Building on Ubuntu 22.04 covers it, Debian 12 and anything newer.

These builds never connect to Chop’s own Community service. To use yours, set `CHOP_CONVEX_URL` to your deployment’s URL when you package. It also receives the [anonymous export counts](#export-privacy). Without it, neither is included.

The builds carry the Chop name and icon for your own use. Before you share one, give it its own name, icon and app ID as described in [TRADEMARK.md](TRADEMARK.md). They’re set in `apps/desktop/package-desktop.mjs` and `app-icon.mjs`.

### Run the checks

Run `bun run test:desktop` from the repository root for hidden Electron tests in an isolated temporary profile. Add names to run only some of them, such as `bun run test:desktop startup storage`. On Linux, install `xvfb` first so the windows stay off your desktop. Set `CHOP_SHOTS` to an existing absolute directory for captures. Run `bun run lint` for lint checks. Use `CHOP_RENDER_TEST=1 CHOP_DOWNLOAD_TEST=1 bun run test:desktop` to also render and probe a synthetic MP4 and download a clip from a temporary localhost server. Set `CHOP_SPEECH_TEST=1` to test local English transcription with synthetic macOS speech. Set `CHOP_TEST_MANAGED_BROWSER=1` alongside the render test to exercise the first-export download even if Chrome is installed.

### Connect Community for development

The local editor and **My styles** work without a backend. To connect a shared feed, run `bunx convex dev --once` from `apps/desktop` and select a development deployment. Convex writes the deployment name and public URL to the ignored `apps/desktop/.env.local`. The dev server in a linked Git worktree falls back to the main checkout’s public feed URL if the worktree has no override. Run `bunx convex dev` there to watch backend changes. Builds that use the same `VITE_CONVEX_URL` share accounts and posts. Mac packages explicitly use the production deployment even when a local developer configuration exists. Never put a deploy key in a Vite variable.

Run `CHOP_COMMUNITY_TEST=1 bun run test:desktop` from the repository root to include the two-account Electron test. It checks that the build points to the configured cloud development deployment, creates test accounts and publishes synthetic references. It removes its posts afterward. The test accounts remain on that deployment.

## Export privacy

**Settings → General → Share anonymous export counts** is on by default. An explicit choice to turn it off is preserved. When enabled in a packaged build, Chop sends a single boolean to Convex after an export succeeds or fails. The counter stores two totals per UTC day. There are no filenames, prompts, media, error messages, account or device identifiers in the event. Like any web request, the connection exposes network metadata such as the source IP to the service. The request uses no Community credentials. Cancellations and tests do not count. Set `DO_NOT_TRACK=1` or `CHOP_TELEMETRY_ENABLED=false` to disable reporting independently of Settings.

## Contribute

Pull requests are welcome. Small fixes can go straight to a PR against `staging`. For features and new platforms, open an issue first. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start, and report security problems [privately](SECURITY.md).

## License

Chop’s code is licensed under the [GNU Affero General Public License v3.0](LICENSE). You can use, change, share and sell it. If you share a modified version, or let people use one over a network, you must offer them its source under the same license.

The license doesn’t cover the Chop name, logo or app icon. See [TRADEMARK.md](TRADEMARK.md). Third-party components keep their own licenses. Videos you make with Chop are yours.

The local app is free and open source. We may charge for optional team and cloud services.
