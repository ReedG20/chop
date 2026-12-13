import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { CANVAS_PRESETS, type CanvasPreset } from "@shared/types"

import { writeJson } from "../files"

export const GSAP_URL = "https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

export function blankComposition(name: string, width: number, height: number): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <title>${escapeHtml(name)}</title>
    <script src="${GSAP_URL}"></script>
    <style>
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      html,
      body {
        width: ${width}px;
        height: ${height}px;
        overflow: hidden;
        background: #000;
      }
      #root {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
      }
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="main"
      data-start="0"
      data-duration="10"
      data-width="${width}"
      data-height="${height}"
      data-fps="30"
    >
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`
}

/** The guide written into every project as CLAUDE.md and AGENTS.md, for any agent that opens the folder. */
function projectGuide(name: string): string {
  return `# ${name}

This folder is a Chop video project. The video is
\`index.html\`: a HyperFrames composition, which is plain HTML that renders to
video frame by frame.

## Layout

- \`index.html\`: the composition. Its root element (\`data-composition-id\`)
  sets the size, frame rate and length of the video.
- \`assets/\`: the media brought into the project. Reference a file as
  \`assets/name.ext\`, with no leading slash. Nothing here is changed,
  replaced or removed by an edit.
- \`generated/\`: media made along the way, such as converted copies,
  extracted audio, generated images, downloaded fonts and transcripts
  (\`hyperframes transcribe <file> -d generated\`). Referenced as
  \`generated/name.ext\`.
- \`compositions/\`: optional scene files mounted from \`index.html\`.
- \`renders/\`: exported videos.
- \`.chop/\`: Chop's own cache, chat history and the files attached to messages. Read an attachment when a message points you at one; otherwise leave the folder alone.

## Rules every edit keeps

1. Anything that appears at a time is an element with \`class="clip"\`, a
   unique \`id\`, \`data-start\`, \`data-duration\` (seconds) and
   \`data-track-index\`. It shows over \`[start, start + duration)\`.
2. The video's length is the root's \`data-duration\`. Raise it when a clip
   runs past it.
3. \`data-track-index\` is only the lane a clip sits on in the timeline. Clips
   that never overlap in time share a lane. Paint order is CSS \`z-index\`.
4. Animation is one paused GSAP timeline per composition, registered as
   \`window.__timelines["<data-composition-id>"]\` after its tweens. Time a
   clip's tweens from that clip's own \`data-start\` and \`data-duration\`,
   read in the script, so they follow it when it is moved or trimmed on the
   timeline.
5. Everything visible is a function of timeline time: no \`Date.now()\`, no
   unseeded \`Math.random()\`, no timers, no network fetches, no
   \`repeat: -1\`.
6. Never tween \`display\` or \`visibility\` on a \`.clip\`; animate a child.
7. Never call \`play()\`, \`pause()\` or seek on media. A \`<video>\` keeps its
   sound with \`data-has-audio="true"\`, otherwise it is \`muted\`. Trim into a
   source with \`data-media-start\`.
8. \`<video>\` and \`<audio>\` use explicit closing tags and no \`crossorigin\`.

Check your work with \`hyperframes lint\` and look at it with
\`hyperframes snapshot --at <seconds>\`.
`
}

/**
 * Earlier versions of the guide, newest first. Chop's own agent doesn't read
 * the guide (it gets the same rules from its skill), but another agent opened
 * on the folder does, so an out-of-date one is brought up to date on open.
 */
export const PAST_GUIDES: ((name: string) => string)[] = [
  (name) => `# ${name}

This folder is a Chop video project. The video is
\`index.html\`: a HyperFrames composition, which is plain HTML that renders to
video frame by frame.

## Layout

- \`index.html\`: the composition. Its root element (\`data-composition-id\`)
  sets the size, frame rate and length of the video.
- \`assets/\`: the media brought into the project. Reference a file as
  \`assets/name.ext\`, with no leading slash. Nothing here is changed,
  replaced or removed by an edit.
- \`generated/\`: media made along the way, such as converted copies,
  extracted audio, generated images and downloaded fonts. Referenced as
  \`generated/name.ext\`.
- \`compositions/\`: optional scene files mounted from \`index.html\`.
- \`renders/\`: exported videos.
- \`.chop/\`: Chop's own cache, chat history and the files attached to messages. Read an attachment when a message points you at one; otherwise leave the folder alone.

## Rules every edit keeps

1. Anything that appears at a time is an element with \`class="clip"\`, a
   unique \`id\`, \`data-start\`, \`data-duration\` (seconds) and
   \`data-track-index\`. It shows over \`[start, start + duration)\`.
2. The video's length is the root's \`data-duration\`. Raise it when a clip
   runs past it.
3. \`data-track-index\` is only the lane a clip sits on in the timeline. Clips
   that never overlap in time share a lane. Paint order is CSS \`z-index\`.
4. Animation is one paused GSAP timeline per composition, registered as
   \`window.__timelines["<data-composition-id>"]\` after its tweens.
5. Everything visible is a function of timeline time: no \`Date.now()\`, no
   unseeded \`Math.random()\`, no timers, no network fetches, no
   \`repeat: -1\`.
6. Never tween \`display\` or \`visibility\` on a \`.clip\`; animate a child.
7. Never call \`play()\`, \`pause()\` or seek on media. A \`<video>\` keeps its
   sound with \`data-has-audio="true"\`, otherwise it is \`muted\`. Trim into a
   source with \`data-media-start\`.
8. \`<video>\` and \`<audio>\` use explicit closing tags and no \`crossorigin\`.

Check your work with \`hyperframes lint\` and look at it with
\`hyperframes snapshot --at <seconds>\`.
`,
  (name) => `# ${name}

This folder is a Chop video project. The video is
\`index.html\`: a HyperFrames composition, which is plain HTML that renders to
video frame by frame.

## Layout

- \`index.html\`: the composition. Its root element (\`data-composition-id\`)
  sets the size, frame rate and length of the video.
- \`assets/\`: footage, audio, images and fonts. Reference them as
  \`assets/name.ext\`, with no leading slash.
- \`compositions/\`: optional scene files mounted from \`index.html\`.
- \`renders/\`: exported videos.
- \`.chop/\`: Chop's own cache and chat history. Leave it alone.

## Rules every edit keeps

1. Anything that appears at a time is an element with \`class="clip"\`, a
   unique \`id\`, \`data-start\`, \`data-duration\` (seconds) and
   \`data-track-index\`. It shows over \`[start, start + duration)\`.
2. The video's length is the root's \`data-duration\`. Raise it when a clip
   runs past it.
3. \`data-track-index\` is only the lane a clip sits on in the timeline. Clips
   that never overlap in time share a lane. Paint order is CSS \`z-index\`.
4. Animation is one paused GSAP timeline per composition, registered as
   \`window.__timelines["<data-composition-id>"]\` after its tweens.
5. Everything visible is a function of timeline time: no \`Date.now()\`, no
   unseeded \`Math.random()\`, no timers, no network fetches, no
   \`repeat: -1\`.
6. Never tween \`display\` or \`visibility\` on a \`.clip\`; animate a child.
7. Never call \`play()\`, \`pause()\` or seek on media. A \`<video>\` keeps its
   sound with \`data-has-audio="true"\`, otherwise it is \`muted\`. Trim into a
   source with \`data-media-start\`.
8. \`<video>\` and \`<audio>\` use explicit closing tags and no \`crossorigin\`.

Check your work with \`hyperframes lint\` and look at it with
\`hyperframes snapshot --at <seconds>\`.
`,
]

const GUIDE_FILES = ["CLAUDE.md", "AGENTS.md"]

/**
 * Rewrites a project's guides that still read exactly like an earlier version
 * Chop wrote. One the person has changed in any way is left alone. Returns the
 * files it rewrote.
 */
export async function refreshProjectGuides(dir: string): Promise<string[]> {
  const rewritten: string[] = []
  for (const file of GUIDE_FILES) {
    const path = join(dir, file)
    const text = await readFile(path, "utf8").catch(() => null)
    const name = text ? /^# (.+)\n/.exec(text)?.[1] : undefined
    if (!text || name === undefined) continue
    if (text === projectGuide(name)) continue
    if (!PAST_GUIDES.some((past) => past(name) === text)) continue
    await writeFile(path, projectGuide(name))
    rewritten.push(file)
  }
  return rewritten
}

const GITIGNORE = `.chop/
.hyperframes/
.waveform-cache/
.media/
renders/
node_modules/
.DS_Store
`

export interface NewProject {
  dir: string
  name: string
  preset: CanvasPreset
}

/** Writes a new project folder. Throws if the folder already holds a project. */
export async function createProjectFiles(project: NewProject): Promise<void> {
  const { width, height } = CANVAS_PRESETS[project.preset]
  if (existsSync(join(project.dir, "index.html"))) {
    throw new Error("That folder already holds a project.")
  }
  await mkdir(join(project.dir, "assets"), { recursive: true })
  const guide = projectGuide(project.name)
  await Promise.all([
    writeFile(join(project.dir, "index.html"), blankComposition(project.name, width, height)),
    writeFile(join(project.dir, "CLAUDE.md"), guide),
    writeFile(join(project.dir, "AGENTS.md"), guide),
    writeFile(join(project.dir, ".gitignore"), GITIGNORE),
    writeJson(join(project.dir, "meta.json"), {
      id: project.name,
      name: project.name,
      createdAt: new Date().toISOString(),
    }),
    writeJson(join(project.dir, "hyperframes.json"), {
      $schema: "https://hyperframes.heygen.com/schema/hyperframes.json",
      paths: {
        blocks: "compositions",
        components: "compositions/components",
        assets: "assets",
      },
    }),
  ])
}

/** A folder name that is safe on disk and still reads like the project name. */
export function folderName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w\s.-]+/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
  return cleaned.slice(0, 80) || "Untitled"
}
