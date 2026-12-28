# Using Chop

## Connect an agent

Install and sign in to Codex, Claude Code or OpenCode separately. The composer defaults to Codex. Choose the agent and model before sending, including on follow-ups. In narrow conversations, the agent button opens a single menu with sections for Agent, Model and Reasoning effort. Each thread remembers its own choices. Codex choices come from its local model cache. OpenCode choices are every `provider/model` that `opencode models` reports, so any provider or API key configured in OpenCode is available here. Claude choices and their version numbers come from the installed CLI, so they match what it will run. Enter a custom model ID in Settings → Agents → Default model → Other model if needed. Default shows the model and effort from local configuration when available and leaves selection to the CLI. Auto means the agent chooses at runtime. Replies show the model reported by the agent. Choose **Reasoning effort** beside the model or **Default reasoning** in Settings → Agents. Chop remembers a separate level for each provider and model. Codex reports levels in its model cache. For custom models and Claude aliases, the installed CLI and model determine which levels are available. OpenCode uses its model variant syntax `provider/model#variant` for the chosen effort. If you return to agent defaults Chop may start a fresh CLI session using your conversation history to avoid retaining an earlier override. An unanswered prompt from a previous build can be submitted with the Send to button. Old messages are never submitted automatically on startup.

The app starts `codex app-server`, `claude -p` or `opencode run --format json` in the current video folder. Each provider handles authentication and usage billing. OpenCode can route requests to any provider configured in it, including its own accounts, API keys and local providers. Prompts, relevant conversation history and asset metadata go to the selected agent. Its tools can read local files and send information to the provider. Changing providers shares conversation context with the newly selected one. Only open trusted projects.

Set the default agent, model and reasoning effort for new threads in **Settings → Agents**. Changes in the composer apply only to that thread. Choose how much the agent can do without asking under **Permissions**. **Full access**, the default, runs any command and changes any file on your Mac without asking. **Auto** lets the agent’s own review approve routine commands and handle risky ones. **Auto-accept edits** asks before most commands and **Ask first** also asks before writing files. When Claude asks about a command, **Allow for this thread** stops it asking about the same kind again until you quit Chop. OpenCode runs headless and cannot show its own prompts, so Chop maps the modes to its permission policy. **Ask first** is read-only: edits, shell commands, subagents, external folders, web tools and code execution are denied. **Auto-accept edits** still denies shell and web tools. Modes that allow editing pass `--auto`, which approves OpenCode asks while keeping your own deny rules in place.

Open Settings with ⌘, to check local tool availability and change permissions for the next message. Settings checks for installed tools. **Set up Chop** also checks the selected agent’s sign-in using its CLI and provides Terminal commands to copy. Run the commands yourself in Terminal. Chop checks again when you return to setup. You can also choose **Check again**. A sign-in check does not measure remaining usage. By default Codex runs without its sandbox and Claude Code bypasses its permission prompts. Auto uses Codex’s automatic approval review with workspace-write, and Claude Code’s auto mode. Where the CLI doesn’t offer the chosen mode, Chop falls back to accepting edits and asking about the rest. Your CLI’s own permission rules still apply. Review tool prompts in the conversation. Stop interrupts a running agent and does not undo completed file edits. Chop saves each thread’s replies and prompts together in the video folder. Provider session IDs stay in the local app profile. The desktop suite uses test subprocesses and never sends real prompts.

Context size and plan usage appear during a turn and on replies when the provider reports them. Values on saved replies are snapshots at the time of the reply. Some agents only provide token counts.

Each video’s sidebar row shows its own progress. Use the button on an active row to stop its agent or cancel its export. Agent turns on separate videos can run concurrently. Each MP4 export has its own destination and waits for the previous render. Closing the main window during a running agent, clip adjustment, or render keeps Chop active. Click its Dock icon to return. Quitting stops work.

## Make an edit

1. Drop files or folders into **Media**. The file and folder buttons also let you browse for them. ZIPs stay intact for the agent to inspect. Folders stay where they are and Chop links to them, so you can attach a whole project without duplicating it. The agent explores a linked folder and decides which files or subfolders to copy into the video. It’s told to leave your originals alone unless you ask for a change. Keep it in place while you work. To keep a snapshot instead, choose **Copy into Chop** from the menu under the folder’s name. Drop examples into **References** or paste a reference URL. Click the site name on its card to reopen the link in your browser. Files travel with the prompt even if you leave them out of the text. Click `@` or `#` for the native mention or style menu. Type either symbol in the prompt to search inline. Filter by typing, move with the arrow keys, choose with Return or Tab and dismiss with Escape. Shift+Return inserts a line break.
2. Use the menu under a filename to switch its role. Use reference notes to explain which details to borrow. Deleting a mention keeps the file attached. Remove it in its section to remove all its mentions. Clear removes a group and ⌘Z restores it.
3. Send to save your video and start the agent. A question can stay in chat. With media, choose an individual original to preview. Chop shows **Current cut** once there’s an edit. Expand the activity line in chat to follow the agent’s plan and recent steps. While an agent is responding, Return defaults to **Steer** to guide the current turn. Claude Code reads it after its current step. Choose **Queue** to send after the response, or press ⌘↩ to do the opposite for one message. Chop remembers your choice. OpenCode does not accept messages mid-turn, so queue with it. Under a queued message, **Send now** steers with it, **Edit** moves it back to the message box ahead of any draft, and the close button removes it.
4. Select a destination above the prompt or create a project there. The proposed name is selected. Type a new name or accept it with Return or by clicking away. Escape cancels. In Library, open a video's **•••** menu to move it. Search across filenames, reference notes, styles and conversations. When you switch pages, unfinished prompts appear under **Drafts** in the sidebar. Select a draft to return to its video or thread. Use its close button and confirm **Discard** to remove just the unsent prompt and attachments.

Open a project folder in Library to browse its videos and shared media. Click the archive icon on a recent video or in Library. Expand **Archived** at the bottom of the sidebar or open **Library → Archive**, then click the restore icon to bring it back. Archived starts collapsed and only appears when it contains videos or projects. Archiving hides a video from Recent and the main Library without deleting its files. Archive membership is saved per library in this app profile.

The sidebar shows up to five recent projects. Choose **Archive Project** from a project’s menu to hide the folder and its contents from Recent and the main Library. Open the folder in **Library → Archive** and choose **Restore project** to bring it back. Videos you archived individually stay archived.

Select text in a sent message or reply, then choose **Add to chat** or press ⌥Return to attach the passage to your draft as a chip, like a timed comment. Type around it to say what should change. The agent receives the whole passage. Hover the chip to read it, click it to find the original in the conversation, or use ⌘Z to undo it.

On an original with audio, **Transcribe locally** runs HyperFrames with whisper-cli and FFmpeg. English is supported and the first run may download a Whisper model. Search the transcript and choose **+** to include a line and its source time. Choose **Edit by word**, then click the first and last word. **Preview** plays the selection. **Append** creates a clip at the end of the sequence, including on an empty timeline. **Cut out** removes a uniquely matched source range on a simple, single-track cut. The original stays intact. Transcripts are cached under Transcripts in the video folder and are available to the agent on subsequent turns.

After the first message the drop areas stay hidden until you drag files into Chop or click **+** beside the agent controls. They stay visible while the draft has media or references.

## Threads and batch editing

Choose **New thread** beside the video name or press ⇧⌘N. Each thread has its own history, draft and agent session. All threads for a video share its latest cut, original media and edit history. Use **New variation** when you want a separate cut. The video stays in one Library row. Once you have several conversations, each gets a tab in the header. Extra tabs scroll sideways, and the menu at the end lists every thread along with conversations from other videos that included this one. Double-click a tab to rename it or right-click for more.

Chop names new videos and threads after their first message. The selected agent’s fastest model writes the name in a separate, short request on your plan. A greeting isn’t enough to name a video, so Chop tries again on the next two messages. It never replaces a name you typed. Choose **Suggest a Name** from a tab’s right-click menu or the video’s **•••** menu to get a new one at any time.

Type `@` to search across the library. Use the category buttons or ⌥↑ and ⌥↓ to filter. Click a sent mention to visit its source, then use ⌘[ to return.

- **Threads** share earlier messages as context. Referencing a thread alone does not add its video to the edit.
- **Media** lets you attach files from other projects or videos. Chop copies them into the current video when you send.
- **Videos** make those cuts available to edit. **Projects** include shared media and the project’s unarchived videos at the time you send. Tell the agent which cuts to change.

For example, select two videos with `@` and ask “Use a subagent for each of these. Cut each to 15 seconds and keep the first spoken line.” Or ask two agents to work on the opening and closing sections of one video. The main agent integrates the sections. Expand **Subagents** to see the individual tasks and their status. Delegation depends on the installed CLI and model and can use additional provider capacity.

The video count above the composer shows the home video and any additional videos available for follow-ups. Click it to visit a video, remove one from the next request or return to just this video. A new video or project mention replaces the previous batch. Use **Queue** to expand a batch during a running turn. While one thread is working, you can prepare another draft on the same cut. Follow **View thread** to answer questions or stop the work. Each changed cut has its own validation and recovery history.

You can also ask for work by name. The agent can search a temporary index of the library and request additional videos or propose new ones in the current project. **Include and continue** adds those videos to this thread and starts another agent turn with your original request. Check the list first. Automatic denial also declines these requests. Stopping leaves any completed edits and newly created videos in place.

<details>
<summary>See the batch controls in Chop</summary>

| Find a project with `@`                                                            | Approve additional videos                                                  | Follow two subagents                                                                            |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![Search results for the Two takes project and its two videos](agent/mentions.png) | ![Chop asks to include Citrine and create New highlight](agent/access.png) | ![Opening and End card running in parallel while Codex waits for approval](agent/subagents.png) |

These screenshots come from the desktop tests, which use sample projects and simulated agent responses.

</details>

## Organize your library

Right-click a project in the sidebar or Library, or click its three-dot button. Choose **Rename Project** and type a new name. Return saves it and Escape cancels. You can also double-click the project heading. Renaming keeps the existing folder on disk so saved links still work. **Show in Finder** opens that folder.

Use the same menus on videos, drafts and styles to change their project. Archive keeps a video in the library. Moving a video to Trash includes its conversation, edits and exports. Moving a whole project to Trash includes its shared media and archived videos. Chop keeps saved styles in the library and makes them available across projects. Both Trash actions require confirmation. Discarding an unsent draft permanently removes that draft.

## Global and project media

Open **Library → Global media** to keep music, footage and artwork available to every project in the current library. Import or drop files there, or choose **Copy to Global Media** from **Project media** or **This video**. Chop stores a separate copy in the library’s `Global Media` folder. In any draft, press ⇧⌘M and choose **Global media**, or type @ to find a file.

Choose **Project media** or press ⇧⌘M in a project. Import or drop files into the pool, search by filename, and click the duration on a thumbnail to preview it. Select clips in sequence, then choose **New video** in Library or **Add to Media** in the composer. This adds the selected clips to the current draft without sending it.

**This video** shows footage already attached to the edit. **Project media** also includes footage from other videos in that project and direct imports. Matching files with the same contents and extension appear once. Reference attachments stay out of the pool. A file already in the pool remains there if you use it as a reference in a separate prompt.

Click the menu button beside a filename and choose **Edit Details** to rename the project item or change its project. Select several files to move or remove them together. Removal hides the shared item and keeps the project copy available to existing drafts. You can undo it immediately. Moving an item adds it to the destination and removes it from the current grid. Right-click a file and choose **Move Project Copy to Trash** to reclaim space. Confirm in the footer. Original files and media already attached to saved edits are preserved.

## Review and export

- Keep the preview open while the agent works. Chop watches the composition and checks for a closed stage element with positive dimensions and duration before refreshing. These checks cannot catch every script or playback error.
- Drag the timeline to scrub. For a single moment choose **Comment here**. For a span choose **Select range** and drag, or hold Shift while dragging. Drag either end to adjust it, or use I and O. With the scrubber focused, Shift and an arrow key extend the selection in tenths of a second. Play previews the selection once. Escape clears it. **Comment on range** places the time in the prompt. Click the timestamp to replay it before sending. Add several timed notes and send them together. Click a time in chat to revisit it. **Replay section** uses the time you marked, which may move after a large change.
- Click a supported caption with its own ID, or use **Edit text** for a timed plain-text clip. Apply a correction to one occurrence or all identical captions. Right-click a selected range and choose **Remove selected time from video** to remove a range within one clip on a simple sequential track and shifts what follows. Use timed feedback for layered edits. With the player focused, ⌘Z restores the previous manual edit.
- Timed comments always seek in the current cut. Chop snapshots local derived media referenced directly in markup and CSS. Back up originals and projects separately. Dynamic script dependencies and previously overwritten files may be unavailable.
- **Export** renders an MP4 with HyperFrames. Choose a destination and keep Chop open. Chop checks dimensions, duration and expected audio tracks for supported clips. Last export offers playback and Finder access. A changed composition or replaced tracked dependency can make the export stale.

## Timeline editor

Choose **Edit timeline** next to **Export** in the viewer, press ⇧⌘E, or choose **Open Timeline Editor** from **Video actions**. The editor is available when the video is idle. It works on the same cut you review and export. Choose **New Variation** first if you want to work on a separate copy.

- **Add** places text or attached footage on a new track at the playhead. Drag the time ruler to scrub. Space plays or pauses. Left and Right step through the 30 fps preview. Hold Shift to step a second.
- Select a clip and drag it along the timeline or onto another track. Hold Option to bypass snapping, or use Option with Left and Right to nudge the clip. The arrow buttons swap neighboring clips on the same track. Moving or deleting a clip leaves the other clips in place.
- Drag either edge to trim. **Source in** changes where playback starts in the original. Use **Split** (⌘B) inside a simple clip to edit the two pieces independently. Linked or animated elements may require a change through chat.
- Choose **Transform** in the inspector to move a supported layer in the viewer. Drag inside its outline to move it or drag a corner to resize it. Hold Option to ignore alignment guides. Escape cancels a drag or exits Transform.
- Type exact values in the inspector. Return applies a field and Escape cancels typing. Changes save automatically. Undo with ⌘Z and redo with ⇧⌘Z.
- Shift-click or Command-click clips to select more. ⌘A selects all. Option and an arrow nudge the selection together. Delete removes the selected clips. Shift-Delete closes the gaps on one simple, non-overlapping track and leaves other tracks in place.
- Select a non-looping imported video or audio clip for **Playback** adjustments. Set speed from 0.5× to 2×, mute, adjust volume, or set fade durations. A waveform shows the source signal with the clip’s level and fades. Speed changes the clip length without moving later clips.
- On imported video, choose a transition color and set fade times in seconds. For a dip between shots, fade out of the first and into the second. Set start and end zoom, move the playhead inside the clip to add up to twelve intermediate zoom keyframes, and adjust brightness, contrast, or saturation. **Apply adjustments** renders a local copy with FFmpeg using the original source. This takes time and disk space. Reapplying after trimming fits the effects to the new range.
- Select timed plain text to set the font, weight, size, and hex color. Choose **Apply style** for that clip or check **All text on track** first. **Export subtitles** saves the selected text track as SRT or WebVTT.
- Drag the dividers to resize the inspector and timeline. Chop remembers both sizes. Double-click a divider to reset it. **Fit** shows the entire cut at the new duration after a trim.

HyperFrames motion graphics play in the preview and render into the MP4. The timeline shows timed elements as clips, including text and graphic layers. Ask for changes to custom animation paths and easing in chat.

- **Done** returns to the conversation with the draft intact. On the next request, Chop gives the agent a short summary of manual changes, including review trims and caption fixes. It asks the agent to read the current cut and preserve those changes unless you ask otherwise.

## Repeat a format

Open the actions menu on a video to choose one of two starting points.

- **Next episode** starts a fresh draft with the project's destination, previous styles and an editable target format and length when available. Choose reusable shots from Project media.
- **New variation** creates an independent copy of the composition, its sources and supported dependencies. The copy starts a separate conversation. Give it a distinct name before exporting each alternative.

## References and styles

Click **References** and paste a link to attach it immediately, or type a link and press Return. Pasting a URL in chat keeps it as editable text. Choose **Use link as reference** to attach it too. Drop local examples here or click the file icon to browse. Write what to borrow directly under each reference. Clicking an optional reference mention also focuses that note. Return goes back to the prompt and Shift+Return adds a line. Click a local or downloaded reference thumbnail to preview it beside your notes. **Add timestamp** pauses a video or audio reference and inserts the current time into its note. Use ⌘Return to finish.

For footage, click the link icon beside **Media** and paste a public video URL, or drop the link onto **Media**. Chop downloads it automatically. Escape or the close button returns to the file drop area. Reference links stay online until you choose **Download**. Click any sent attachment or its `@` mention to see the file, notes and original URL, including after a download. Use only media you have permission to download. Availability and format depend on the site. Files are cached in the library’s Downloads folder. Downloading the same URL again reuses the local copy.

**Settings → Storage** shows the size of tracked downloads and the amount eligible for cleanup. Use **Keep offline** to protect individual files or **Clear unused downloads** to move eligible files to Trash. By default Chop checks on startup and daily while open, and moves unused downloads to Trash after 30 days. Choose 7, 30 or 90 days or Never. Empty Trash to reclaim space. Shared disk blocks can make the space recovered smaller than the file sizes shown.

Chop skips active drafts and leaves originals, project assets, saved styles and unrecognized files alone. Download history and links are stored locally per library. Under **Previous downloads**, use **Download again** if the source is still available or **Forget** to remove the history entry. Keep an offline copy of anything you can’t afford to lose.

**My styles** starts empty. Open **Styles** in the sidebar to bundle instructions, files or both. A single style can cover any mix of decisions, and you can combine several styles in a prompt. You can also save a reference note or any agent reply as a style. Display names keep their punctuation. Chop collapses repeated spaces and creates a separate hyphenated handle for use in chat. Styles are available across projects by default. The project checkbox limits where a style appears in the # picker. It does not limit which styles the agent can consult. Choose **Save look** on a supported caption to capture its typography and a sample. Select it with `#` in a prompt to share its instructions and asset context with the agent. The library stores each style in its own folder under Styles with style.md, style.json and Assets.

Style suggestions appear below the latest reply, starting with the first cut. If the agent leaves the list empty, Chop can offer a draft from your reference notes and links without another agent request. This works when you reopen an older edit, too. Open **Styles** above the conversation to review suggestions without losing your place. The agent can refine them as you give feedback. Review a suggestion to edit the instructions, links, example files and preview before saving it. An update shows the current instructions for comparison. Closing an inline suggestion hides it for this visit. Reopen **Styles** to see it again or dismiss it there to skip that proposal. **Review conversation** asks Codex, Claude Code or OpenCode to read the saved history in a separate request on your plan. It starts with the thread’s agent. Use the menu beside it to pick another.

The agent can consult the entire style library from any thread, including styles scoped to other projects. Project scope controls the `#` picker. You can ask the agent to create, revise, rename, move or remove styles. Review proposed changes in the conversation. Existing edits keep their copies of applied styles.

Hover over or focus a style card in My styles to play its first local video reference muted. Reduce Motion disables autoplay. Links and still images alone have no motion preview. The Styles grid shows the complete frame, including titles and subtitles at the edges. Click a cover in the editor to enlarge it. Under **References**, click an image or video to inspect it without changing the cover. Press Escape or choose **Done** to return to the editor. Under **Preview**, choose an icon, a reference image or a frame from the cut when available. A linked video can contribute a still while keeping its URL for future motion and pacing analysis. Screenshots and contact sheets can travel with the style. **Generate with** saves the style immediately and uses your agent plan to create a still illustration. The result appears in Styles and the `#` picker and stays separate from the reference files sent to future edits.

Chop asks agents to keep disposable analysis downloads in a temporary folder for each turn. Chop removes that folder after the turn and checks for abandoned folders when the library reopens. This cleanup leaves your originals, explicit downloads and saved style files alone.

### Community styles

Open **Styles → Community** to browse **Popular** or **Newest**, or search for a creator or technique. Popular ranks by likes, with newer styles first on ties. Search ranks by relevance.

Anyone can inspect a style. Check the instructions before saving because your editing agent can consult your library. **Save to My styles** keeps an offline copy with the creator’s username. **Save and use** also inserts it into your draft. If the name is taken, Chop adds a number. When you already have the original or a saved copy, **Use style** inserts that local version into a compatible draft. Chop remembers which style you published on this Mac even if you rename it. For older posts, Chop checks the signed-in author, name, description and instructions to identify the original.

To publish, choose **Share style** in Community or **Share to Community** in a local style’s menu. Create a username and password with Convex Auth. Your username appears on your posts. There is no email reset. You can like another creator’s style once and remove your like at any time.

Review the public name, description and instructions. Chop preselects reference links (8,192 characters total), a caption sample with its formatting (up to 2,000 characters) and up to three stills, starting with the cover. Uncheck private links and images and remove sensitive text before choosing **Publish style**. To swap an image when three are selected, deselect one first.

Chop resizes stills to at most 1280 pixels on the longest side. The server decodes and re-encodes each still as WebP and limits it to 256 KiB. Videos, other files, filenames, project metadata and unchecked references stay on your Mac.

Publishing makes an independent copy. Editing or deleting your local version leaves the public copy alone. Choose **Shared by me**, open a style and choose **Unpublish** to remove the post and its images. Copies already saved by other people remain in their libraries.

## Shortcuts

The sidebar shows live activity and requests for approval. Completed rows show the project or agent, available duration and time since the last message.

Press ⌘K to search commands, videos, drafts and projects. Use the arrow keys and Return to choose a result, or Escape to cancel. ⇧⌘K goes straight to Library search.

Press ⌃Tab to return to the last workspace page. Hold Control and press Tab repeatedly to move through recent pages, or add Shift to reverse direction. Release Control to switch or press Escape to stay.

Chop follows the Mac appearance by default. Choose **System**, **Light** or **Dark** in **Settings → General → Appearance**.

In **Settings → Shortcuts**, select a shortcut and press new keys to change it. Escape cancels recording. Reset one shortcut or restore all defaults.

Use ⌘N for a new video and ⌘[ or ⌘] to navigate. **New video** and ⌘N inherit the destination when you’re inside a project folder. Elsewhere they start with **No project**. Use ⌘S to toggle the sidebar, ⌘P to toggle the preview and ⌘, to bring Settings forward. Drag the divider to resize the preview or double-click it to reset.

Space plays or pauses the visible cut or original, even after a click on a sidebar or preview button. Text fields keep Space for typing. On the cut, Left and Right skip one second, Shift+Left and Shift+Right skip five seconds, and C attaches the playhead or selected range to your prompt.

## Local storage

The default library is `~/Movies/Chop`. Settings → Library → Switch folder opens a separate library in the chosen folder. It leaves the previous library in place. Open only folders you trust. Avoid editing the same library in two app instances.

Opening Chop again brings the running copy forward. To switch builds, let active work finish and quit with ⌘Q first. If an older copy is holding your drafts open, quit that copy and choose **Restart Chop** in the new one. You can keep the same library.

Projects contain a project.json file, a media.json index for direct imports and retained footage, and shared Assets and References folders as needed. Each video under Videos has a video.json, the original conversation.jsonl, a HyperFrames index.html and local assets. Additional conversations are stored as JSON Lines files under Threads in that same folder. Files use content-based filenames to avoid collisions. Attached folders are linked by their location. Folders you copy into Chop get a separate snapshot, including nested files and empty directories but not symbolic links or special files. Original names are stored in the conversation. On the same APFS volume, Chop uses native copy-on-write clones so independent files can share disk space until changed. When cloning is unavailable, including across drives, Chop falls back to a full copy. New messages in the same video reuse existing assets. Moving a video leaves shared media in its previous project. Keep original footage and backups.

Chop preserves external edits to index.html. Importing clips leaves the cut intact. Restart the app to pick up other external file changes.

Unsent prompts and attachments are autosaved in local IndexedDB per library, video and thread. Drafts are specific to the app profile and origin. The first launch on each origin imports saved prototype videos without deleting the old IndexedDB data. Development and production can share disk projects but have separate drafts and migration markers.
