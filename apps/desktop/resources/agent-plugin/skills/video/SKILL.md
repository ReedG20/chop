---
name: video
description: Read first before making or changing anything in a Chop video project. Covers how index.html becomes video (HyperFrames), the rules the renderer and Chop's timeline depend on, how to add media, titles, motion and sound, and how to check your work.
---

# Making video in Chop

The project's `index.html` is a HyperFrames composition: a web page that renders to video by seeking one paused timeline frame by frame, so every render is identical. Chop shows that same file to the person as a live preview and a timeline. You write HTML, CSS and GSAP; they see clips.

## What the person sees

Every element with a `data-start` is a clip on their timeline. They can select, move, trim, split, duplicate and delete clips, and each of those rewrites attributes in `index.html`. So:

- **Give every timed element a unique, readable `id`** (`intro-title`, `street-b-roll`, `music`). The timeline can show an element without one but can't edit it, and the id is the clip's name there.
- **Write timed elements in the HTML**, never create them from script. Chop reads the file, not the running page.
- **Use plain numbers for timing** (`data-start="3.5"`). A relative start like `intro + 0.5` works, but the first time they drag that clip it becomes a fixed number.
- **Read `index.html` again before each edit.** They may have moved things since your last turn. Build on what is there.
- **Change the file in place.** A script is a fine way to write a first draft with many similar elements (caption groups, a run of cuts), but once the person has the file, make each later change as an edit to the file as it now stands. Never regenerate it from your script: the script doesn't know what they changed, and your scratchpad doesn't outlive the session.
- **Don't link clips with `data-link`.** Chop does not move linked clips together yet. Keep a video's sound on the `<video>` (`data-has-audio="true"`) unless they need it on its own track.
- A scene mounted from another file (`data-composition-src`) is one clip on their timeline. They can retime the scene as a whole, not what is inside it.
- **They watch you work as steps, not commands.** The chat names what each thing you do is for ("Listening to interview.mov", "Finding the pauses", "Changing the edit") and keeps the command itself out of sight. Give every Bash call a short `description` in those words, starting with the `-ing` form of a verb and naming the media file it is about, and keep one job to a command where you can.

## The contract

`hyperframes check --json` reports most violations with a `Fix:` line.

1. Every timed element has `class="clip"`, `data-start` and `data-duration` in seconds, and shows over `[start, start + duration)`: land an end state just before its end. `data-track-index` is only the timeline lane; paint order is `z-index`.
2. The video's length is the root's `data-duration`. Anything past it is cut; raise it when you add something that ends later.
3. Each composition builds one paused GSAP timeline and registers it after its tweens: `window.__timelines["<data-composition-id>"] = tl`.
4. No `Date.now()`, unseeded `Math.random()`, network fetches, timers or `repeat: -1`. Everything visible is a function of timeline time.
5. Never tween `display`, `visibility` or `autoAlpha` on a `.clip`; animate a child. The runtime shows and hides the clip itself.
6. No CSS `transform` on an element GSAP transforms; animate transforms, not `left`/`top`/`width`/`height`.
7. Never `play()`, `pause()` or seek media. A `<video>` keeps its sound with `data-has-audio="true"`, otherwise it is `muted`. Music and voice are `<audio>` elements.
8. Every `<audio>` has an `id`. No `crossorigin` on media. Time the `<video>` itself, never a wrapper around it.
9. Only the bundled fonts (listed in `references/format.md`) resolve by name; any other family needs `@font-face` pointing at a file in `generated/fonts/`.
10. Media paths are `assets/...` or `generated/...` with no leading slash.

## Lanes

`data-track-index` never changes the render; it is how the edit reads on the timeline. Track 0 is the top lane.

What paints in front is `z-index`. Put it in each clip's own `style` attribute rather than a stylesheet, starting at 1: the person can reorder layers by hand (Bring to front, Send to back), and Chop does that by rewriting the inline value.

- Clips that never overlap in time share a lane. Footage back to back: one lane.
- Titles and overlays over footage: the next lane. A second overlay lane only where two overlap.
- Music gets its own lane; so does voice; sound effects share one.
- A new clip goes on the lowest lane where it overlaps nothing. Two clips must never overlap on the same lane.

## Adding media

`assets/` holds the media the person brought in: use it where it is and leave the folder exactly as they made it. Whatever you produce yourself (extracted audio, a generated image or voice, a download, a converted copy) goes in `generated/`. Convert or copy their footage only when the original cannot be used as it is, and tell them what you made and why.

Ask `list_media` what is in the project; it gives every file's kind, length and size. Then write the clip the way Chop's own drop does, so it behaves like one they added by hand:

```html
<video id="street" class="clip" src="assets/street.mp4"
  data-start="0" data-duration="6" data-track-index="0"
  playsinline data-has-audio="true"
  style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;z-index:1"></video>

<img id="poster" class="clip" src="assets/poster.png"
  data-start="6" data-duration="4" data-track-index="0"
  style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;z-index:2" />

<audio id="music" class="clip" src="assets/music.m4a"
  data-start="0" data-duration="10" data-track-index="2" data-volume="0.6"></audio>
```

- Silent footage: `muted playsinline` instead of `data-has-audio`.
- Trim with `data-media-start` (seconds into the source) and `data-duration`. Never ask for more than the file has.
- Speed is `data-playback-rate`; the clip then covers `data-duration × rate` seconds of source.
- `object-fit: cover` fills the frame and crops; `contain` shows everything. Choose on purpose.

## Looking at the footage

- **Speech:** `hyperframes transcribe <file> -d generated --json` writes every word with its start and end to `generated/transcript.json`. Without `-d generated` it writes into `assets/`, which is theirs. Each run overwrites that file, so rename it (`generated/take.words.json`) before transcribing the next one. Language, music and checking a transcript: `references/captions.md`.
- **Speech models:** `hyperframes models list` says which are installed; `transcribe` uses Parakeet when it is, which places words more precisely than whisper. Never search the disk for models, binaries or other tools: `hyperframes`, `ffmpeg` and `ffprobe` are on PATH, and Chop checks for them at launch.
- **Downloads:** a model that isn't installed downloads on first use, about 640 MB for Parakeet, 470 MB for whisper and 170 MB for background removal. When none is installed, install Parakeet (`hyperframes models install parakeet`) rather than letting `transcribe` fetch whisper as well. Don't install a second model to improve on one that works without asking first; cut on silences (`ffmpeg … -af silencedetect`) where word times are loose. Say in your reply what you downloaded.
- **Pictures:** a contact sheet shows a clip at a glance: `ffmpeg -i <file> -vf "fps=1/4,scale=180:-1,tile=6x4" -frames:v 1 <sheet>.jpg`.
- Working files you only read (extracted audio, contact sheets, test renders) go in your scratchpad, not the project. Anything a later turn will need, such as a transcript, goes in `generated/`.

## Titles, graphics and motion

A graphic is a timed element with children you animate:

```html
<div id="title" class="clip" data-start="0.5" data-duration="3" data-track-index="1"
  style="position:absolute;inset:0;z-index:10;display:grid;place-items:center">
  <h1 id="title-text" style="font:900 140px Inter;color:#fff;margin:0">Night Market</h1>
</div>
<script>
  const tl = window.__timelines["main"]
  const clip = (id) => document.getElementById(id).dataset
  const startOf = (id) => Number(clip(id).start)
  const endOf = (id) => startOf(id) + Number(clip(id).duration)
  tl.fromTo("#title-text", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, startOf("title"))
  tl.to("#title-text", { opacity: 0, duration: 0.3, ease: "power2.in" }, endOf("title") - 0.3)
</script>
```

- **Time a clip's tweens from that clip.** When the person moves or trims a clip, Chop rewrites only its `data-start` and `data-duration`, then reloads the page. A tween at a fixed second stays behind: the clip arrives with its entrance already played. Place entrances at `startOf(id) + offset` and exits at `endOf(id) - offset`, reading the clip's own attributes as above, and they follow every move and trim. Define the three helpers once, after the timeline is created, in each file that uses them (a scene file's `id`s and times are its own).
- Fixed seconds are right only for something tied to the whole video rather than to one clip, such as a beat in the music.
- One GSAP timeline for the file. A new project already creates and registers it; add tweens to it rather than making a second one, and keep the registration.
- Keep text inside the middle 80% of the frame and everything important inside 90%.
- A piece that tells something over about 15 seconds deserves sound on its visible actions and usually music, unless they asked for silence (`references/sound.md`).

## Scenes in their own files

Under about 20 seconds, or a single scene: keep everything in `index.html`; it is the easiest for them to edit on the timeline. For a longer film, put each scene in `compositions/<name>.html` and mount it from `index.html` with a host element (`references/format.md` shows both files). Then:

- The host, the scene's root and its timeline key share one id, or every render waits 45 seconds on that scene.
- Everything in a scene file sits inside `<template>`, and its root is styled as `#root`.
- Use `fromTo`, not `from`, inside a scene.

## Check your work

- After structural changes: `hyperframes lint` (fast) or `hyperframes check --json` (lint plus layout and motion checks). Fix every error; weigh every warning.
- Before you say something looks right, look at it: `hyperframes snapshot --at 2.5` writes a still you can read. Snapshot what you changed, at the moments that matter.
- `hyperframes timeline --json` lists every clip with its resolved times: quicker than reading every file.
- Use `seek` to put their playhead on what you changed, so they are looking at it when they read your reply.

Run commands as `hyperframes <command>` from the project folder. Each one explains itself with `--help`.

## What to read next

| The request | Read |
| --- | --- |
| Attributes, variables, fonts, timing rules, lint errors | `references/format.md` |
| Motion: eases, titles, cuts, punch-ins, speed, holds | `references/motion.md` |
| GSAP details, Lottie, 3D, canvas | `references/runtimes.md` |
| Captions; cards over a talking head | `references/captions.md`; `references/overlays.md` |
| Music and sound effects | `references/sound.md` |
| A film over ~15 s that tells something | `references/story.md`, then `references/spec.md` |
| Borrowing another film's style | `references/look.md` |
| Reviewing a finished piece | `references/review.md` |
| A place, a map, a website, kinetic type | `references/film.md` |
| Launch or promo; explainer; music video; data; vertical; 3D; character | `references/types/<kind>.md` |

These references come from HyperFrames and were written for its own tools. Where they differ from this page, this page wins:

- "Studio" and "the HyperFrames desktop app" mean Chop's preview and timeline. Never suggest another app.
- Skills they name with a slash (`/media-use`, `/hyperframes-registry`, `/hyperframes-cli`, `/slideshow`) are not installed here. Do the work directly, and use `hyperframes <command> --help` where they point at CLI documentation.
- Skip anything about usage notes, accounts, plans, `memory`, `events`, `usage`, `catch-up`, cloud rendering, publishing or HeyGen services. Chop is local and has no account.
- Do not render for delivery. The person exports from Chop.
- Their examples place tweens at fixed seconds. In Chop, time a clip's tweens from that clip (Titles, graphics and motion).
