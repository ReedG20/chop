# Chop

An agentic video editor for the Mac. README.md explains the product and the layout;
this file is what to know before changing the code.

## Ground rules

- `index.html` in a project folder is the only source of truth. Nothing about a
  clip may live anywhere else (no sidecar project file, no state in the renderer
  that the file can't reproduce).
- Edits to it go through `packages/composition` (`applyOps`), which rewrites the
  exact attribute bytes and nothing around them. Never re-serialise the document.
- The agent, the timeline and an outside text editor all change the same file.
  `ProjectSession` (apps/desktop/src/main/project/session.ts) watches it, parses
  it and owns undo, which is a stack of whole-file snapshots. An agent turn is
  one undo step.
- The renderer talks to the main process only through the typed channels in
  `apps/desktop/src/shared/ipc.ts`. Add a channel there first; the preload
  allow-list and both sides are typed from it.
- The preview runs code the agent wrote, so it is a cross-origin iframe served by
  `previewServer.ts` on loopback, behind a per-project token. Keep it that way.
- A project has two media folders. `assets/` is the person's own: only an
  import writes to it. `generated/` is for anything made along the way, by the
  agent or by Chop. The media panel lists them apart, and the agent's prompt and
  `video` skill say the same; keep the three in step.

## Playback

- Chop owns time and sound; the preview only draws. `lib/playback.ts` plays each
  clip's audio from decoded samples on a Web Audio clock, tells the preview
  which clips it has taken (`set-parent-audio`) and what time it is
  (`audio-clock`). The playhead reads that clock, never the preview's reports.
- Do not go back to letting the preview play the sound. Its media elements start
  late and are then sped up to catch the clock, which is audible as speech
  running fast after every cut.
- `lib/audioPlan.ts` decides which clips Chop plays. A clip it cannot reproduce
  exactly (changed speed, a loop, effects, a file outside the project) stays
  with the preview, which still follows Chop's clock.
- The sound comes from `project:audio`: ffmpeg extracts a file's track to FLAC in
  `.chop/cache`, starting at time zero so a position in it is a position in the
  source. Sources over 15 minutes are held in mono, over an hour not at all.
- The picture is held back by the output device's latency, so play starts a
  moment late on wireless speakers. That is the price of lips matching sound.

## Claude Code

- Chop drives the user's own `claude` binary through `@anthropic-ai/claude-agent-sdk`
  (`apps/desktop/src/main/agent/session.ts`): a streaming-input `query()` kept open
  across turns, `canUseTool` bridged to the approval cards, `sessionId` then `resume`.
- The SDK is pinned. Its options change between versions; read its `sdk.d.ts`
  rather than trusting memory when touching the session code.
- The session is isolated from the user's own Claude Code setup: no settings
  files (`settingSources: []`), only Chop's MCP server (`strictMcpConfig`), only
  the `chop:video` skill, and the built-in tools in `AGENT_TOOLS`
  (`agent/tools.ts`). Only the sign-in settings are carried over
  (`readSignInSettings` in `agent/env.ts`). Adding a tool or skill is a choice:
  each one costs every request and widens what an edit can reach.
- To see what a session loads without a model turn, start a `query()` with the
  same options and read `initializationResult()`, `mcpServerStatus()` and
  `getContextUsage()`.
- What the agent knows about Chop is in `resources/agent-plugin/skills/video/SKILL.md`
  and the short system-prompt addition in `agent/prompt.ts`. When the editor gains
  a behaviour the agent should respect, say so there.

## Interface

- A project opens as a conversation, and the rest arrives when it is needed.
  The window is always the same four panels (chat, preview, timeline, side
  panel) in one of four arrangements: `chat` (nothing to watch yet), `watch`
  (the preview beside the chat, with the strip under it), `mini` (the preview
  shrunk into the title bar) and `edit` (the full editor). Do not add a second
  screen or a modal for something one of these already holds.
- To the person there are three views, Chat, Watch and Edit, and the switch in
  the title bar (and View > Chat / Watch / Edit, ⌘1 to ⌘3) goes from any one
  straight to any other. Watch is only offered once there is something to
  watch. Go through `showView` in `lib/commands.ts`; closing the editor from
  its own toolbar returns to whichever view it was opened from.
- The title bar reads left to right: the project and what it is made of (name,
  media, format), then how it is being looked at (the shrunk preview, the view
  switch), then Export.
- `lib/layout.ts` is the only place a panel gets a size. It is a pure function
  with tests; `components/Editor.tsx` positions the panels from what it returns.
  Panels are never unmounted to hide them (the preview frame would reload):
  they are parked off the right edge with `shown: false`. Movement between
  arrangements is a CSS transition that is switched on only just after the
  arrangement changes, so resizing the window or dragging a splitter is not
  animated.
- What a project has open (`editing`, `minimized`, the dragged preview width)
  lives in `store/view.ts` and is remembered per project. An old project opens
  the way it was left; a new one opens as a conversation.
- Under the preview, the strip (`components/timeline/Strip.tsx`) is the hint of
  the timeline: a map of every clip, play, the time, undo, and the way into the
  editor. It holds only what someone watching needs. Anything that changes a
  clip belongs in the editor, and the keys and menu commands that change clips
  are ignored while the editor is closed, so nothing unseen can be edited.
- The project's media and a message's attachments are different things and
  live in different places. Media is what the video is made from: it sits
  behind the Media button by the project's name (the same `MediaBin` the
  editor's side panel shows), and files dropped on the window join it. A
  project that has only just been started (nothing said, nothing on the
  timeline, the editor closed) lays that list out under the message box
  instead, since bringing footage in is the likely first move; the Media
  button is not shown until it steps back there. `lib/mediaPlace.ts` decides
  which, and it is never both. There are no suggested prompts under the
  message box.
  Attachments are files for Chop to look at with one message (a reference, a
  script, a screenshot): the + in the message box, a paste, or a drop on the
  message box. They are copied to `.chop/attachments/` and listed for Claude
  Code in an `<attached>` block; they never appear in the media list. Do not
  put project media in the message box.
- When the editor opens, the timeline fits the whole composition to the width
  its panel is going to have (`Timeline` is told that width; do not measure the
  panel while it is still moving). Once the person zooms, the scale and scroll
  position are theirs: kept across closing the editor and across restarts
  (`fit` and `timelineScroll` in `store/editor.ts`, saved by `store/view.ts`).
  Zoom keys are ignored while the editor is closed.
- The chat column keeps to a readable measure however wide its panel is. With
  nothing said yet the message box sits mid-panel under a greeting and glides
  to the bottom with the first message.
- Surfaces, not strokes. The window is a desk (`--background`) holding panels
  (`--card`, the `panel` utility in `apps/desktop/src/renderer/src/styles.css`).
  Panels are separated by `--panel-gap`, never by a 1px rule; the splitters are
  those gaps. Inside a panel, group with a fill (`bg-muted`), a radius and space
  before reaching for a border. Buttons that are not the primary action are
  `variant="secondary"` (a fill), not `outline`.
- Restyle shadcn through tokens only: `packages/ui/src/styles/globals.css` for
  colour, the `@theme` block in the desktop `styles.css` for type, plus classes
  at the call site. Do not edit `packages/ui/src/components/*`; one change there
  reaches every component that shares the class. The tokens are shared with
  `apps/web`.
- The type scale overrides Tailwind's own size names (`text-2xs` to `text-2xl`),
  with weights 450 / 550 / 650. Use those, not `text-[13px]` or a new named
  size: `cn()` (tailwind-merge) reads an unknown `text-*` as a colour and drops
  it next to `text-muted-foreground`.
- Tooltips are for the icon someone is unsure of. They wait 900ms, and an
  `IconButton` whose icon says it all (play, mute, add, delete, zoom) takes
  `tooltip={false}`. A button with a visible label never has one, and do not
  use `title=` to explain how something works.
- Icons go through `Icon` / `IconButton` in `components/ui.tsx` (18px, stroke 2,
  heavier when small). `Icon` sets its size with a `size-(--icon)` class because
  shadcn's Button otherwise forces every icon to 16px.
- Timeline geometry lives in `components/timeline/ClipView.tsx` and
  `store/editor.ts` (`TIMELINE_ORIGIN`, `RULER_HEIGHT`, `LANE_HEIGHT`,
  `LANE_GAP`, `TRACK_HEIGHT`). Lanes are filled bands with no header column.
  Play, timecode, undo and redo live in the timeline toolbar, which collapses
  with container queries; check it at the minimum window size after adding to it.
- On the timeline the ruler moves the playhead (with a ghost on hover showing
  where a click lands) and the lanes are about clips: a click in a gap lets go
  of the selection, a drag draws a selection box. Neither moves the playhead.
- A selected clip is a lifted white frame, not an outline in the text colour.
  Icon-only buttons are rounded squares; buttons with a label are pills. Play is
  one of them, not a filled circle. The exception is inside the message box,
  where the + is a circle to match the send button across from it.
- Clips are drawn `CLIP_INSET` narrower than their time on each side, so
  neighbours on a lane are separated by a sliver of lane rather than touching.
  The gap is drawing only: snapping, hit-testing and the file use real times.
- While an edge is dragged, the preview shows the source frame the clip now
  starts or ends on, with the time and the new length (`TrimFrame`, fed by
  `lib/trim.ts`). It is laid over the stage, not floated by the clip, and reads
  the original file from the preview server; the packaged CSP allows that with
  `media-src`.
- The chat shows work, not commands. `components/chat/work.ts` turns each tool
  call into what it is for the video ("Listening to take.mov", "Changing the
  edit") and gathers every run of thinking and tool calls between two messages
  into one block (`components/chat/Activity.tsx`). While Chop is at it the block
  is a card: a doodle of the work in hand, what Chop last said to itself, and a
  mark for each thing done. Afterwards it folds to one line. The steps are one
  press away and the command and its output one more; never put a command on
  the first level. A new kind of work gets a case in `describe` (with a test in
  `work.test.ts`) and, if nothing fits, a doodle.
- Ink is anything drawn by hand: doodles, the scribble Chop makes while it
  thinks, the plus on "New project", the line under the greeting, the garden on
  the launcher.
  Sketches are plain points (`lib/ink/doodles.ts`, `lib/ink/paths.ts`),
  `lib/ink/press.ts` draws each one once with p5.brush on a hidden WebGL canvas
  into a strip of frames, and `components/ink.tsx` shows the strip as a CSS mask
  in the colour of the text around it. Nothing is drawn live: p5.brush is
  handsome and slow. A drawing boils (`live`) only while the thing it stands
  for is happening or under the pointer, at about seven frames a second; do not
  raise that. The one thing that boils all the time is the garden in the
  launcher's bottom right corner (`components/Garden.tsx`): black ink, planted
  from a seed with mixed pens, sizes and leans, a few plants at a time so the
  window opens first. Do not leave any other ink boiling on a screen at rest.
  Ink is meant to be seen: keep lines heavy enough to read at their size
  (`weightFor` in `ink.tsx`). Where there is no WebGL the same sketch is drawn
  as plain SVG.
- Hand-made does not only mean ink. The other touches, each with one job:
  - In what Chop writes, a plain list has its dashes put in by hand (`Dash`)
    and a break is a line drawn across (`Ruled`). Numbered lists, tables and
    code stay typeset.
  - Corners. While files are held over the window, corners are drawn round
    where they will land (`Corners`), and boil for as long as the drop is on
    its way.
  Keep these out of the editor's working parts: the timeline, the inspector
  and the preview are exact, and that is the contrast that makes the rest
  read as hand-made.
- Ink carries no meaning on its own: a doodle sits next to words that say the
  same thing, and is hidden from screen readers. Icons on controls stay
  Hugeicons through `Icon`; doodles are for what Chop is doing and for the few
  places the app greets someone.
- Type is Allo with `font-variation-settings: "ROND" 28`. Do not raise the
  roundness towards its maximum.
- Seal red is reserved for the playhead, the send button, the working indicator
  (the doodle of what Chop is doing right now) and the mark. Primary buttons
  are ink.
- Words in the interface describe what the person sees ("clip", "lane", "Chop"),
  never the machinery ("element", "track index", "the SDK").
- Tailwind note: clip colours are `bg-pigment-*`. `bg-clip-text` and friends are
  Tailwind's own background-clip utilities, which is how a text clip once lost
  its colour.
- Settings (`components/dialogs/Settings.tsx`) is one window of tabs down the
  left: General, Appearance, Claude Code, About. It keeps one size whichever
  tab is open. A new setting is a `Row` or a `SwitchRow` in the tab it belongs
  to, not a new section in a long list. When something Chop needs is missing it
  opens on the tab that says so (`tabInTrouble`).

## Motion

Small movements that say what just happened. Each has one job; none of them
decorates. Their styles are in `apps/desktop/src/renderer/src/styles/`
(`transport.css`, `timeline.css`), imported by `styles.css`. Morphing icons, a
rail of steps in the chat, a beam round the message box, dust on delete, clips
that lift and tilt, a scissors pointer and dotted drop areas were all built,
tried and taken out. Do not bring one back unasked.

- Times roll only when they jump. `PlayheadTime` and `LengthTime`
  (`components/Timecode.tsx`) roll a changed digit on a click, a step, Home or
  End, or an undo, never during playback or a drag. A time's text is always
  exactly its timecode, because the old digit is drawn by a pseudo-element
  (`RollingText`).
- Export says what it is doing and does not change colour
  (`components/ExportButton.tsx`): a frame feeds out while it runs, then a tick
  and "Exported" for two seconds. A failed or cancelled export is simply
  Export again; the dialog says why.
- The thumb of a segmented control moves by its two edges, the leading one
  first, and settles with `--settle`. Overshoot stays at a few percent.
- The ruler leans towards the pointer: ticks near it rise in a bell, with a
  finer tier (`lib/ruler.ts`) that lies flat until then. The timeline only
  writes where the pointer stands (`--lean-at`); each tick works out its own
  height in CSS. Do not drive it from React state. Raise `RULER_HEIGHT` and
  `--tick-peak` together or not at all.
- Reduced motion: the global rule in `styles.css` shortens durations but not
  delays, so anything staggered zeroes its own delays. Motion drawn by hand
  asks `reducedMotion()` (`lib/motion.ts`).
- In keyframes, write animated numbers plainly. A value built from `var()` or
  `calc()` may not interpolate: it jumps at the halfway point.

## Paper and koi

The only two decorations (ink, under Interface, is Chop's own hand rather than
decoration). Both are on until switched off in Settings >
Appearance (`paper` and `koi` in `AppSettings`), and the interface must be whole
without them. Landscapes, reliefs, painted charms, dot pictures and an embossed
mark were tried and taken out.

- The paper (`styles/paper.css`) is the desk's: anything that should carry it
  takes `data-desk`, and the panels stay flat. It is a tile made by
  `art-src/paper/paper.py` from measurements of a reference, not a copy of it;
  to change it, change the script and run it again. Its rules are unlayered on
  purpose, so that no utility's `background` shorthand wipes the picture.
- The koi (`components/chat/Koi.tsx`, `lib/koi.ts`, `styles/koi.css`) drift
  behind an empty chat, printed through a dot screen (`lib/dots.ts`) on a grid
  fixed to the panel, so dots never shimmer. A fish is a spine dragged after a
  wandering head, and it is not an outline that gets filled: each dot works
  out its tone from where it lies along the spine and how far off it
  (`backTone`, `paint`), one sample per dot. Its marks are a seeded stepped
  band broken into islands (`marksFor`), with a generator of their own so that
  redrawing a coat never changes where a fish swims; fins and tail are fans.
  Each has two coats (`COATS`), chosen by `--koi-paper`, because a dot picture
  cannot simply be inverted: on the dark panel bright is a big dot, on paper
  dark is. They choose somewhere to go in open water and only pass under the
  words, the message box and the ideas (found by the `ideas` anchor), which
  thin the dots round them; a fish mostly under them fades as a whole, and
  where one fish lies over another the lower is held back round the upper. A
  key in the message box is a tap: they dart away and drift back. When the
  chat stops being empty they leave by the nearest edge and the canvas stops
  drawing. While the panel changes size they are out of sight and nothing is
  measured (`resized` in `Koi.tsx`); measuring as it slid moved the grid and
  swapped the fish on the way. They are one dark grey throughout
  (`--koi-ink`); other colours were tried and dropped. With reduced motion the
  one still is taken at a moment when every fish is whole and clear of the
  words. Their size, pitch, ink and where they keep to are the custom
  properties at the top of the stylesheet; the fish and their lengths are in
  `school()`.
- The koi find what they swim round by name, not by reaching into it: the
  greeting, the message box and the ideas call `artAnchor(name)` (`lib/art.ts`)
  and the koi ask `useAnchor`. Their layer (`.art-layer`) sits behind the chat,
  takes no pointer and is `aria-hidden`. Colours are read when drawing and again
  when the theme changes, through `onThemeChange`: with reduced motion every
  colour is a very short transition, and a reading taken as the class flips is
  still the old theme's. The frame loop stops when they are at rest, hidden or
  the window is in the background. They never use seal red.

## Checks

`bun run typecheck`, `bun run lint`, `bun run test`, and `bun run test:e2e`
(builds, then drives the real app). `CHOP_E2E_AGENT=1` adds the tests that talk
to Claude Code. Run the e2e suite after touching the timeline, the preview, IPC
or the agent session. `newProject()` in `e2e/app.ts` opens the editor, because
most tests are about it; pass `{ editor: false }` to test what a new project
looks like.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
