# What makes a Bench-like app feel slow in Low Power Mode, and what keeps ours fast

> **Note from the session that commissioned this probe (10 December 2026).** The scratch folder named below is outside the repo; its `results/` folders hold the raw data behind every table. Rechecked by that session at 19:25, on AC power, with the probe's own runner and 5 start rounds per state (`scratch/probe/results/parent-off-start.jsonl` and `parent-on-start.jsonl`): start to interactive 309 to 346 ms with Low Power Mode off and 545 to 558 ms with it on, which agrees with section 2. Nothing else was rerun. After the report was written, the T3 Code test project named in section 7 was removed with `t3 project remove --force`. Finding for ADR 0010: the build probe of 9 December measured with Low Power Mode on, so its start times are Low Power Mode times; its comparisons hold.

Investigation run on 10 December 2026, 17:05 to about 19:30, on the MacBook Air M4 (60 Hz display), plugged in the whole time (AC power, 79–80 %). I switched Low Power Mode on and off myself in System Settings > Battery (section 7).

Labels: **Observed**: I ran it and saw it. **Read**: source code or documentation (path given). **Inferred**: my conclusion from the two.

Words used below:
- **Low Power Mode (LPM):** the macOS setting "Stromsparmodus". On this Mac it is set to "only on battery", so it is on whenever the Mac runs on battery.
- **Input to painted result:** the time from the click or key press until the frame that shows the result has been drawn. I measure it inside the page: the event's own timestamp, then the first animation frame in which the result is in the page, then a task after that frame (the same method as the earlier probe).
- **Event Timing:** the browser's own measurement of an input until the next frame is *presented* on screen. It includes the GPU and display step, rounds to 8 ms, and is what the eye sees. Here it was 20–50 ms longer than "input to painted result".
- **Long task / long animation frame (LoAF):** a stretch of work on the page's main thread longer than 50 ms. While it runs, the page cannot react to input or draw.
- **Frames over 20 ms:** at 60 Hz a frame is due every 16.7 ms; a gap over 20 ms is a dropped frame.
- **Noise floor (A/A):** the same thing measured twice and compared. A difference counts only when its 95 % interval excludes zero and it is larger than this floor (the method of `scripts/analyze.py` in the earlier probe).

Scratch folder: `~/Projekte/dm_bench-check/feel/scratch/` (called `scratch/` below). Every table names its result file.

---

## Answers first

**1. Does Low Power Mode make T3 Code slower, where, and by how much?**
Yes, but only where T3 does a block of work in one go. In LPM, every click that changes the view (thread switch, model menu, command palette, settings) takes 60–230 ms from input to painted result instead of 50–150 ms, and 100–260 ms until it is on screen. That pushes many clicks over the roughly 100 ms at which a reaction stops feeling instant. With the few rounds I could run, the difference passed the noise floor for the first thread after a start (+81 ms) and for settings sections (+34 to +38 ms); revisits, menus and the palette were 7–66 ms slower in the median, inside the floor. Typing, scrolling and a streaming answer did not get slower: they cost little per frame, so the frame rhythm, not the CPU, sets their pace (Observed, section 1).

**2. Does our decided stack have the same weakness?**
Yes, for the same kind of work. Everything that fits into one frame (switching to a Session kept in memory, streaming into three Sessions, typing, the frame rate while scrolling) was equally fast with LPM on and off. Every large block of work took about 1.8 times as long: start to "interactive" went from 320 to 570 ms, opening a screen that highlights a 600-line file from 350 to 650 ms, and scrolling 2,000 messages produced 122 ms of long tasks with LPM on and none with it off (Observed, section 2). The probe report of 9 December was, by all signs, measured in LPM (section 2).

**3. What do T3 Code and Orca do, and what do they leave out?**
T3 loads a thread's data when the pointer rests on its sidebar entry or presses it, keeps the last state of a thread in memory for 5 minutes plus a persisted copy, sends only a window of the thread, caches highlighted code, and preloads route code "on intent". Orca keeps chat tabs mounted but hidden in React's `<Activity>`, prewarms the terminals of the hovered and neighbouring workspaces, and loads split code once input has been quiet. Both test speed with their own benchmarks; neither runs them under CPU throttling or LPM, and T3's switch benchmark is not part of CI (Read, section 3).

**4. Which techniques make switching and navigating fast in our stack?**
Not the ones Daniel named, at least not for switching. Fetching the messages again from the Host on every switch cost 3–5 ms more than keeping them in memory (a switch takes about 30 ms, two frames), and starting the fetch at pointer-down or hover gained nothing measurable; keeping 50 Session views alive hidden gained nothing either and cost about 200 MiB more renderer memory than fetching again (60 MiB more than keeping only the messages) and 40 times the page elements. The time goes into large blocks of rendering work: the first open of a heavy screen, highlighting code, the first visit after start. Loading the split code early in idle time saved nothing measurable; also preparing the screen's highlighter early saved 21–34 ms of 350–650. What helps is keeping every piece of work small enough for one frame, and that is a design rule, not a cache (Observed, section 4).

**5. Can "does not feel slow" become a check?**
Yes. A Playwright script that launches the real Electron app and clicks through it measured switch times with a spread of a few ms between runs (section 5). Chromium's CPU throttling at rate 2 reproduced the LPM numbers for large blocks of work almost exactly (654 against 659 ms for the heavy screen), so a check on AC power or in CI can stand in for a Mac in LPM. I propose budgets in section 5.

---

## 1. T3 Code and Orca with Low Power Mode on and off

### How I drove them (Observed)

- **T3 Code 0.1.15** (the installed app, Chromium 152 inside) and **Orca 1.4.299**, both started from their app bundles with Chromium's remote-debugging switch (`--remote-debugging-port`) and `--disable-backgrounding-occluded-windows`. Both accepted the switch. I connected Playwright (`playwright-core` 1.65.2) to the running window over the Chrome DevTools Protocol (CDP) and sent every click, key and wheel event through CDP's input commands. These travel through the browser process into the page like real input.
- The windows came to the front when launched, so they were painted (a covered Chromium window does not paint). Every result row records the frontmost app and the power state.
- **A click as a person makes it:** pointer moves onto the target, rests 250 ms, presses, holds 80 ms, releases. Times count from the click (the release), as T3's own benchmark does.
- **In-page probes** (`scratch/tools/probes.js`): long animation frames, long tasks, Event Timing, a frame log, and for each step the first frame in which the result is in the page.
- **T3 test material:** a test project `scratch/t3-project/` added with `t3 project add`, and one thread in it (Claude Haiku 5.5, created with `t3 thread start`). Streaming answers were requested in that thread with `t3 thread send`. **Thread switching and scrolling used six of Daniel's existing threads, read-only** (no titles here). Typing went into the composer of my own thread and was deleted again; nothing was sent from the composer.
- **Rounds:** for each round I set LPM, quit and restarted T3, waited 25 s, then ran three plans: 18 switches (6 first visits, 12 revisits), the other interactions, and a streaming answer. LPM off: 3 rounds (17:45, 17:55, 18:01). LPM on: 2 rounds (17:50, 17:58) plus a pilot round (17:41) whose switch numbers agree and are not in the table. Load average 1.7–2.6.
- **Where the time goes:** a CDP trace of 12 revisits per round, split into script, style, layout and paint by self time of the trace events (`scratch/tools/trace-switch.mjs`).

### T3 Code: input to painted result (Observed)

Source: `scratch/results/t3-analysis.md`, from `t3-{on,off}-N-{switch,ui,stream}.jsonl`, made by `scratch/tools/app-analyze.py t3 on-1`. The A/A floor compares two rounds of the same power state; with only 2–3 rounds per state it is wide.

| Interaction | n off / on | LPM off, median (p90) | LPM on, median (p90) | Δ (95 % interval) | A/A floor | Verdict |
|---|---|---|---|---|---|---|
| Switch to a thread, first visit, first thread after start | 3 / 2 | 148 (150) | 229 (232) | +81 (+73 … +87) | ±9 | **slower in LPM** |
| Switch, first visit, next five threads | 15 / 10 | 64 (91) | 79 (134) | +15 (+5 … +38) | ±57 | within floor |
| Switch, revisit | 36 / 24 | 54 (70) | 61 (86) | +7 (0 … +18) | ±21 | within floor |
| Model menu opens | 6 / 4 | 64 (73) | 86 (101) | +21 (+5 … +41) | ±27 | within floor |
| Command palette (⌘K) opens | 6 / 4 | 88 (116) | 154 (193) | +66 (+9 … +117) | ±105 | within floor |
| Settings dialog opens | 9 / 6 | 74 (88) | 111–118 (133) | +38 to +43 | ±23 to ±48 | slower in one of two measures |
| Settings: switch to the "Appearance" section | 3 / 2 | 96 (102) | 130 (131) | +34 (+24 … +38) | ±8 | **slower in LPM** |
| Typing: key to next frame | 117 / 78 keys | 10.8 (18.0) | 10.8 (17.8) | 0 | ±4.7 | no difference |
| Typing: Event Timing of the key | 117 / 78 | 40 (56) | 44 (56) | +4 | ±8 | no difference |
| Typing while an answer streams: key to next frame | 111 / 74 | 13.7 (19.2) | 13.3 (20.0) | 0 | ±5.3 | no difference |
| Scrolling a long thread, 90 wheel steps up (loads earlier turns) and down | 3 / 2 each | 0 frames over 20 ms, 0 ms LoAF | 0 and 0 | – | – | no difference |
| A streaming answer, 10 s window (text grew by about 9,000 characters) | 3 / 2 | 0 frames over 20 ms, 0 ms LoAF | 0 and 0 | – | – | no difference |

**What the eye sees** (Event Timing, input to presented frame, median): thread revisit 80 ms off, 96 ms on; first thread after start 176 against 260 ms; command palette 116 against 184 ms; model menu 96 against 120 ms; settings dialog 112 against 144 ms. The **first** command palette of each app start took 112–136 ms off and 192–224 ms on (Observed, same files).

**Every switch and menu is one block of main-thread work.** The long-animation-frame time inside each step is almost the whole step (for example 57 of 61 ms for a revisit in LPM). The page can neither draw nor react during it. No HTTP request for thread data was made during a switch (only an occasional telemetry post); the data came from the open WebSocket or from T3's caches (Observed: resource entries).

**Where the time goes in a T3 thread switch** (CDP trace, main thread, self time per switch including the work in the 1.2 s after it; `scratch/results/traces.jsonl`):

| Part | LPM off (3 rounds) | LPM on (2 rounds) |
|---|---|---|
| Script (JavaScript: React, T3's state atoms) | 67–68 ms | 74 ms |
| Unattributed task time | 26 ms | 27 ms |
| Style recalculation | 26 ms | 30 ms |
| Paint, layerize, commit | 19 ms | 20 ms |
| Layout | 10.5 ms | 14.6 ms |
| Garbage collection | 4–7 ms | 5 ms |
| **Total** | **158–163 ms** | **178 ms** |

The page holds only 1,000–2,000 elements and 2–14 timeline rows after a switch (Observed), so the cost is JavaScript and style work, not a large page. Waiting for T3's server was not visible in any switch.

**Not established for T3:** whether the 150 ms hover prefetch that `main` has (section 3) is in the installed 0.1.15; I did not watch the WebSocket traffic per hover.

### Orca (Observed)

Orca had only its home workspace, so I measured what one workspace offers: switching between its terminal tab and its chat tab, the settings menu, opening Settings, typing in the chat composer (not sent), and scrolling the file explorer. I chose "Später einrichten" (set up later) in its first-run dialog and skipped its tour (section 7). 2 rounds per power state, Orca restarted for each (18:09–18:15). Source: `scratch/results/orca-{off,on}-{1,2}.jsonl`.

| Interaction | n off / on | LPM off, median (p90) | LPM on, median (p90) |
|---|---|---|---|
| Tab switch to the terminal, from the click | 6 / 6 | 29 (63) | 30 (81) |
| Tab switch to the chat, from the click | 6 / 6 | 47 (52) | 50 (56) |
| Settings page opens from the menu, first open after start, from the click | 2 / 2 | 388–401 | 401–402 |
| Settings page, later opens | 2 / 2 | 90, 90 | 117, 120 |
| Settings menu (opens on press), first open after start, from the press | 2 / 2 | 331–334 | 331–339 |
| Settings menu, later opens, from the press | 2 / 2 | 23–26 | 25–27 |
| Typing in the chat composer: key to next frame | 78 / 78 | 12 (18) | 12 (19) |
| Typing: Event Timing of the key | 78 / 78 | 48 (56) | 48 (56) |
| File explorer, 60 wheel steps: frames over 20 ms | 2 / 2 | 2–4 of 225 | 2–4 of 226 |

Orca's tab switches and typing did not change with LPM. Its later Settings opens went from 90 to about 118 ms. Its first Settings open and its first menu open cost about 400 and 330 ms in both states; that the page loads code for them then is my reading of it (Inferred), I did not trace it. I did not stream an answer in Orca: its chat was set to Opus 5.5 with full access in the home folder, and I did not want an agent running there.

## 2. Our decided stack: the probe app with Low Power Mode on and off

**What I ran (Observed).** The packaged `base` build of the earlier probe (`~/Projekte/dm_bench-check/stack/build-tool-scratch/out.noindex/own/base/`), unchanged, with its runner and analysis copied into `scratch/probe/scripts/`. Its own `base` / `base-AA` pair gives the noise floor. Phases alternated LPM off, on, off, on, each with 8 start rounds (cold and warm) and 3 full scenario rounds of both variants:

| Phase | Time | LPM | Power | Load (1 min) at start |
|---|---|---|---|---|
| off-1 | 17:09–17:15 | 0 | AC, 80 % | 6.5 (falling to 2.0) |
| off-1b (start only) | 17:15–17:17 | 0 | AC | 1.9 |
| on-1 | 17:18–17:24 | 1 | AC | 2.5 |
| off-2 | 17:25–17:31 | 0 | AC | 1.8 |
| on-2 | 17:31–17:38 | 1 | AC | 2.5 |

"off-1b" was meant to be an LPM-on phase; my switching script had failed silently, so it ran with LPM off. It is counted as LPM off, which the recorded `pmset` state confirms. One run of off-1 (17:14:53–17:15:14) overlapped a 20-second smoke test of mine. Result files: `scratch/probe/results/q2-start.md` and `q2-full.md`, from `q2-*-start.jsonl` and `q2-*-full.jsonl`, made with `scripts/q2analyze.py` (it relabels the phases and calls the earlier `analyze.py`).

| Metric | LPM off, median | LPM on, median | Δ (95 % interval) | A/A floor | Verdict |
|---|---|---|---|---|---|
| Cold start: Electron ready (ms) | 128 | 223 | +94 (+89 … +111) | ±12 | **slower** |
| Cold start: first paint (ms) | 275 | 457 | +182 (+165 … +191) | ±24 | **slower** |
| Cold start: interactive (ms) | 315 | 558 | +243 (+235 … +257) | ±21 | **slower, +77 %** |
| Warm start: interactive (ms) | 324 | 574 | +250 (+240 … +261) | ±13 | **slower, +77 %** |
| WebSocket create to open (ms) | 11.1 | 21.1 | +10.0 | ±6.9 | **slower** |
| Scroll 2,000 messages: long tasks (ms) | 0 | 122 | +122 | ±0 | **more** (2 long frames instead of none) |
| Scroll: frames over 20 ms (%) | 0.21 | 0.47 | +0.26 | ±0.34 | no measurable difference |
| Scroll: frames over 50 ms (%) | 0.00 | 0.08 | +0.08 | ±0.00 | at the edge (about 1 frame in 1,180) |
| Scroll: CPU, renderer (s) | 8.1 | 10.8 | +2.8 | ±1.4 | **more, +34 %** |
| Streaming, three Sessions: frames over 20 ms (%) | 0.00 | 0.00 | 0 | ±0 | no difference |
| Streaming: CPU, all processes (s) | 1.81 | 1.81 | 0 | ±0.38 | no difference |
| Typing during streaming: key to next frame p50 / p95 (ms) | 9.6 / 17.2 | 9.5 / 17.6 | 0 | ±0.7 / ±0.9 | no difference |
| Memory after streaming, all processes (MiB) | 379 | 382 | +3 | ±8 | no difference |
| 1,000 IPC round trips (ms) | 53.6 | 62.6 | +9.0 | ±6.2 | **slower** |

**So the same pattern as T3 (Inferred from both).** Work that fits easily into a frame (streaming at 80 pieces a second into three Sessions, typing) did not change. Work that comes as one large block took about 1.8 times as long (start), and the sustained work of scrolling used a third more CPU and turned two stretches that stayed under 50 ms into long tasks. My reading of the mechanism, not established: LPM lowers how fast the CPU cores may run; short bursts are paced by the 16.7 ms frame anyway, long blocks run at the lower speed for their whole length.

**The probe report of 9 December was, by all signs, measured with LPM on (Inferred).** Its numbers match today's LPM-on numbers, not the LPM-off ones: interactive 536 ms (today 558 on, 315 off), WebSocket connect 20.65 ms (today 21.1 on, 11.1 off), scroll long tasks 122 ms (today 122 on, 0 off). Its *comparisons* between build tools stay valid, because every variant ran in the same state; its absolute numbers are LPM numbers. The brief's note that an evening recheck on AC gave the same start times (548 ms) does not fit an LPM-off run; I could not establish what the power state was then.

## 3. What T3 Code and Orca do to feel fast, and what they leave out

Read at T3 `098e018d` and Orca `6d91bf33` (both `main`, pulled at 17:07 today). The installed apps can differ from `main`; what I observed in them is marked.

### T3 Code

- **Prefetch on intent.** A sidebar thread row starts loading the thread when the mouse rests on it for 150 ms, or at pointer-down, "so the click renders the timeline in its first frame instead of an empty one"; it lets go 1 s after the pointer leaves (Read: `apps/web/src/components/sidebar/useThreadIntentPrefetch.ts`). The router preloads route code and loaders on intent for every link (`defaultPreload: "intent"`, Read: `apps/web/src/router.ts`). Settings sections preload their code and slow queries on hover or focus (Read: `components/settings/useSettingsSectionPrefetch.ts`). Right-panel surfaces have explicit chunk preloads (Read: `components/chat/rightPanelSurfacePreload.ts`).
- **Thread data: memory first, then a stored copy, then catch-up.** A thread's live state is dropped when nothing shows it, but its last snapshot stays in memory for 5 minutes (`THREAD_SNAPSHOT_IDLE_TTL_MS = 5 * 60_000`) and a copy is persisted. Opening a thread shows that snapshot at once and then streams only the events after its sequence number (Read: `packages/client-runtime/src/state/threads.ts:253–330` and `:1691–1730`, `threadRetention.ts`). In the running app no HTTP request happened during a switch (Observed).
- **Bounded windows.** The server sends a window of the thread, not the whole history; older turns load on demand, and raw tool output is left off thread snapshots (Read: `docs/internals/16_performance-regressions.md`, "Wire and payload budgets"). Observed: a long thread showed a "Load earlier turns" button, and 90 wheel steps up grew the scroll height from 6,344 to 22,846 px without a dropped frame.
- **Small page.** After a switch the page held 1,000–2,000 elements and 2–14 timeline rows (Observed).
- **Caches for rendered text.** Highlighted code is cached in an LRU cache of 500 entries or 50 MB (Read: `components/chat/MarkdownCodeBlock.tsx:31–37`); markdown parsing shares a cache keyed by configuration (Read: `components/ChatMarkdown.tsx:280`); highlighters are created once per language (Read: `lib/syntaxHighlighting.ts:18–36`).
- **One chat view, kept under overlays.** One `ChatView` stays mounted across thread switches and draft promotion (Read: `routes/_chat.tsx:13`); Settings and Usage open as a dialog over the thread, which stays mounted, "inert and in place" (Read: `components/ThreadRouteView.tsx:78`; Observed: the settings dialog over the thread).
- **Speed checks.** One benchmark per surface with A/B alternation, A/A noise floors and bootstrap comparison: `report:client` drives headless Chromium through thread switches (first visit and revisit separately), typing, scrolling, the palette and settings, and records Event Timing, long animation frames and dropped frames; `--trace` splits each step into forced layout and JavaScript by package (Read: `docs/internals/16_performance-regressions.md`, `scripts/metrics/web/client-metrics.ts:450–560`). Only the wire and payload budgets run in CI (`thread-transfer-report.yml`); the switch benchmark is run by hand (Read: `.github/workflows/`, no workflow calls `report:client`).
- **Left out.** No CPU throttling and no LPM in any benchmark; the client benchmark runs headless Chromium, not the desktop window (Read: no `setCPUThrottlingRate` or throttling flag in `scripts/`). Thread views are not kept alive in `<Activity>`; a switch re-renders the one `ChatView` with the new thread (Read). And every switch is still one block of 50–90 ms of main-thread work on this Mac, 60–230 ms in LPM (Observed, section 1).

### Orca

- **Chat tabs kept mounted, hidden.** Each chat tab of a workspace sits in a retained pane under React's `<Activity mode="hidden">` with its effects disconnected while hidden (Read: `src/renderer/src/components/native-chat/pane/routing/NativeChatSurfaceHost.tsx:134–195`). Hidden chat views are released to bound memory; their small view state (open details, a half-written answer, the reading position) is kept per tab, up to 16 transcripts per tab (Read: `native-chat/pane/ownership/native-chat-view-memory.ts:23–31`, `viewport/navigation/use-native-chat-reading-position.ts:11`).
- **Prewarming.** Hovering a workspace prewarms its terminals; the two workspaces one keyboard step away are kept warm; at most three extra workspaces stay mounted, and each stage (mount, layout, WebGL) runs as its own task "so a slow pointer sweep never stacks mount, style/layout and WebGL into one long frame" (Read: `components/terminal/worktree-prewarm/terminal-worktree-prewarm.ts:1–12`).
- **Code loaded when input is quiet.** Lazy dialogs (new-workspace composer, worktree jump palette, session history) preload their code 500 ms after start once input has been quiet for 300 ms, at the latest after 2 s (Read: `app-shell/startup/use-preload-after-input-quiet.ts`, `lib/window-activity/input-quiet-scheduler.ts`).
- **Virtualised transcript that keeps row sizes.** TanStack Virtual with six rows of overscan; measured row heights are kept per transcript so that coming back needs no forced layout in the first frame (Read: `viewport/virtualization/use-native-chat-transcript-window.ts`, `use-native-chat-kept-row-sizes.ts:14–15`).
- **Streaming paced.** Streamed text is revealed word by word at a steady pace (Read, earlier report `client-stack.md`: `markdown/use-native-chat-paced-text.ts`).
- **Speed checks.** 332 `*.performance.test.*` files that count work (lookups, renders, scans) rather than time, run in CI by `performance-contracts.yml`, plus an Oxlint performance audit; timing benchmarks (`bench:startup`, `bench:main-thread-jank`, `bench:cold-park-reveal` and others) are run by hand (Read: `package.json` scripts, `.github/workflows/performance-contracts.yml`, `tests/tools/benchmarks/main-thread-jank-bench.mjs`).
- **Left out.** No CPU throttling or LPM runs either (Read). The first open of Settings and of its main menu took 330–400 ms in both power states (Observed, section 1), so the quiet-time preload does not cover them.

## 4. Which techniques make switching and navigating fast in our stack (measured)

### The experiment app (Observed: built and run)

A copy of the probe in `scratch/probe/`, built with the same own scripts as variant `feel` (and `feel2` for the warm-up). Same stack, versions and settings as `base`. What I added:
- **A sidebar of Sessions** (`src/renderer/switch.tsx`). Each Session has a 2,000-message history from the probe's generator (prose, code in 8 languages, tool outputs including 1,500-line ones), shown in a Legend List that starts at the end. The Host keeps every history ready, as a database read would (`src/host/host.ts`).
- **Real clicks** sent by the main process with `webContents.sendInputEvent`: pointer onto the entry, rest 250 ms, press, hold 80 ms, release (`src/main/main.ts`, `click`).
- **Measured** in the page: from the click (and from the press) to the first painted frame showing rows of the new Session; long animation frames and long tasks in that window; when the Host's data arrived.
- **A heavy screen**: a lazily loaded "file viewer" (`src/renderer/viewer.tsx`) with its own highlighter and 8 grammars the chat does not use, which highlights a 600-line file when it opens. It stands for any later screen that does real work when it opens (a diff, a file, a long tool output).
- **Each run:** 4 first visits, 12 revisits, then the file viewer once. 9 strategies, 2 runs each per phase, 4 phases (LPM on 18:17 and 18:41, off 18:27 and 18:53), interleaved by the runner, with `sw-memory-AA` as the noise floor. Memory runs: 50 Sessions visited once each, memory after 5, 20 and 50.

The strategies:
- **(a) `sw-refetch`**: messages fetched from the Host on every switch, dropped when the Session is left.
- **(b) `sw-memory`**: kept in the Client's store after the first fetch. The view is built again on every switch, so this is also **(c)**.
- **(d) `sw-keepalive`**: (b) plus every visited Session view kept mounted and hidden in React's `<Activity>`.
- **(e) `sw-prefetch-down` / `sw-prefetch-hover`**: (a), but the fetch starts at pointer-down, or 150 ms after the pointer rests on the entry (T3's rule).
- **(f) `sw-chunk-idle`**: the viewer's code is loaded in idle time after the first paint; `sw-chunk-idleinit` also creates its highlighter then.
- **`sw-window`**: (a), but only the last 100 messages are fetched (T3's bounded window).
- **`w-warm`**: after the first paint, in idle time, the chat's highlighter and its 8 grammars are loaded once (for the first-visit cost).

Result files: `scratch/probe/results/q4.md` (from `q4-{on,off}-{1,2}.jsonl` and `q4mem-*.jsonl`, `scripts/q4analyze.py`), `q4w.md` for the warm-up. Four of about 1,200 switches carried a click timestamp from before the press, an artefact of my input path; they are dropped (their time from the press was normal, about 100 ms).

### Switching: input to painted result (Observed, medians in ms)

| Strategy | Revisit, LPM off | Revisit, LPM on | First visit, LPM off | First visit, LPM on |
|---|---|---|---|---|
| (b)/(c) kept in memory, view rebuilt | 31.5 | 30.2 | 41.9 | 43.5 |
| A/A (same again) | 30.6 | 30.2 | 40.2 | 42.9 |
| (a) fetched again every time | 34.6 (**+3.1**) | 35.0 (**+4.8**) | 41.2 | 43.2 |
| bounded window of 100 | 32.8 | 33.0 | 36.7 | 36.1 |
| (e) fetch at pointer-down | 31.2 | 31.5 | 35.0 | 36.9 |
| (e) fetch on hover | 31.9 | 32.1 | 40.9 | 41.4 |
| (d) view kept alive in `<Activity>` | 29.5 | 30.0 | 43.7 | 46.2 |
| Noise floor (A/A, 95 %) | ±2.6 | ±2.5 | ±29 | ±18 |

Only (a) is measurably different, and only by 3–5 ms. Everything else lies inside the floor. n = 48 revisits and 16 first visits per strategy and power state.

- **A switch takes two frames, with or without LPM.** About 30 ms from the click, no long task, no dropped frame (Observed: long animation frames 0 ms, frames over 20 ms 0 for revisits). When the data is fetched, it arrives 20–30 ms after the click (Observed: Host message 101–110 ms after the press; the click comes about 82 ms after the press), within those two frames.
- **The first visit after the app starts is the slow one:** about 70 ms with LPM off and 85–90 ms on, with a long animation frame of 60–75 ms (Observed). Later first visits take 36–44 ms. The difference is one-time work after start (Inferred). The warm-up test below shows that it is not Shiki loading its grammars; what it is, I did not establish.

### Memory for keeping Sessions (Observed, MiB of the renderer process, phys_footprint; 2 runs per state, the two power states agree within 15 MiB)

| Strategy | After 5 Sessions | After 20 | After 50 | Page elements after 50 |
|---|---|---|---|---|
| (a) fetched again, dropped on leave | 124 | 136–139 | 156–158 | 940 |
| (b) kept in memory | 127 | 187–188 | 300 | 940 |
| (d) kept in memory and the view kept alive | 128–129 | 202–207 | 356–359 | 39,939 |

Each 2,000-message Session held in memory costs about 3.8 MiB in the renderer; keeping its view alive adds about 1.2 MiB and 800 page elements (Inferred from the table). The renderer starts at 32 MiB idle.

### The heavy screen: first open of the file viewer (Observed, ms)

| Strategy | LPM off | LPM on | Verdict |
|---|---|---|---|
| Lazy: code loaded on the click | 354 | 649 | reference |
| A/A | 358 | 661 | floor ±18 off, ±15 on |
| (f) code loaded in idle time after the first paint | 349 | 636 | no measurable difference |
| (f) code loaded and highlighter created in idle time | 333 (**−21**) | 616 (**−32**) | **faster** by 6 % and 5 % |

Almost the whole time is one long task of about 290 ms (off) or 540 ms (on): highlighting the 600 lines when the screen renders (Observed: long task in the window; the long task stays when the code is already loaded). Loading the code early does not touch it.

### Idle-time warm-up of the chat's highlighter (Observed)

`w-warm` loads the chat's highlighter and its 8 grammars in idle time after the first paint; `w-warm-idleinit` also prepares the file viewer. 2 runs per variant and power state (LPM off 19:06, on 19:11; `scratch/probe/results/q4w.md`).
- First visit after start: 75 / 66 ms (reference and A/A) against 73 ms warmed, LPM off; 87 / 85 against 88 ms, LPM on. **No measurable gain.** So the extra cost of the first visit is not the grammars; what it is (code warming up, Legend List's first measuring) I did not establish.
- Revisits: no difference (±2–6 ms floors).
- File viewer with its highlighter prepared in idle time: −22 ms off, −34 ms on, the same as in the main batch.

### What each technique gains and costs

| Technique | Gain in this stack (Observed) | Cost (Observed) | Worth it? (Inferred) |
|---|---|---|---|
| (a) fetch on every switch | – (reference for b) | +3 to +5 ms per switch | Fine for a local Host. Keeps the renderer at 156 MiB after 50 Sessions |
| (b) keep messages in memory | 3–5 ms per switch | +3.8 MiB per 2,000-message Session; 300 MiB after 50 | Keep a few recent Sessions, not all |
| (c) rebuild the view on every switch | – | 2 frames per switch | Fine with a virtualised list: only the visible rows are built |
| (d) keep views alive in `<Activity>` | 0–2 ms, within the floor | +1.2 MiB and 800 page elements per Session; 359 MiB and 39,939 elements after 50 | **No** for Session views |
| (e) fetch at pointer-down or on hover | 0–2 ms on revisits, within the floor; the first visit was not measurably faster | an extra request when the pointer only passes by | Not needed while the Host answers in under a frame |
| (f) load split code in idle time | nothing measurable (−5 to −12 ms of 350–650) | nothing measurable | Harmless, but not the fix |
| (f) and prepare the screen's highlighter in idle time | −21 to −34 ms (5–6 %) | the work moves to idle time | Small help |
| Bounded window (last 100 messages) | within the floor | – | Matters for a remote Host and very long Sessions, not here |
| Warm-up of the chat's grammars | nothing measurable | – | No |

**Daniel's two ideas.**
- *Cache all screens at first load:* here that is (b) plus (d) plus (f) for every screen. It did not make switching faster, because a switch already takes only two frames, and it raised memory by up to 200 MiB and the page by 40,000 elements for 50 Sessions (Observed). It also cannot help the first open of a heavy screen: the code was there, the time went into the work the screen does when it renders (Observed: (f) gained nothing measurable).
- *Preload the screens a user is likely to open next:* (e) and (f). They gained 0–34 ms where the slow cases cost 70–650 ms (Observed).
- **Where the time is actually lost** (Observed in all three apps): in single blocks of main-thread work of 50 ms and more. In T3 every switch and menu is one, in Orca the first opens, in the probe the start, the first visit after start and the heavy screen. LPM makes exactly these about 1.8 times longer and leaves frame-sized work alone.
- **What would help instead** (Inferred, not built): keep every step that follows an input inside one or two frames, and split heavy rendering into pieces under 50 ms that arrive over several frames: show the file or diff at once as plain text and colour it piece by piece, as a streaming answer does. Orca does this for its terminal prewarming: "each stage is its own task so a slow pointer sweep never stacks mount, style/layout and WebGL into one long frame" (Read, section 3). A highlighter in a Web Worker would move the work off the main thread; T3 has a worker pool for diffs (`components/DiffWorkerPoolProvider.tsx`, Read, not examined). Neither was measured here.

---

## 5. "The Bench does not feel slow" as a check before every commit and in CI

### Can Playwright drive the real Electron window and measure repeatably? Yes (Observed)

`scratch/tools/pw-check.mjs` launches the packaged experiment app with Playwright's `_electron.launch`, clicks the sidebar with `page.mouse` (move, rest, press, hold, release), and measures input to painted result with the same in-page probes. The app took the launch without any change. Results in `scratch/probe/results/q5.md` (from `scratch/results/pw-*.jsonl` and `pwheavy-off.jsonl`).

| Step (LPM off unless stated) | Throttling rate | Launches × steps | Median | Spread between launches |
|---|---|---|---|---|
| Revisit switch | 1 | 3 × 12 | 22.0 ms | 0.8 ms (per-launch medians 22.0–22.8) |
| Revisit switch | 2 | 3 × 12 | 25.1 ms | 3.9 ms |
| Revisit switch | 3 | 3 × 12 | 22.5 ms | 1.1 ms |
| Revisit switch, **LPM on** | 1 | 3 × 12 | 22.5 ms | 1.6 ms |
| First visit after start | 1 | 4 × 1 | 82 ms | 72–83 (11.5 ms) |
| First visit after start | 2 | 4 × 1 | 111 ms | 98–117 (18.8 ms) |
| Heavy screen, first open | 1 | 4 × 1 | 361 ms | 360.5–363.2 (2.7 ms) |
| Heavy screen, first open | 2 | 4 × 1 | 669 ms | 666.7–672.3 (5.6 ms) |

The Playwright numbers sit a few ms off the app's self-driven ones (22 against 30 ms for a revisit), because the input arrives through a different path at a different point of the frame (Inferred). A check must compare a build with the same harness, never with numbers from another harness.

### Does CDP CPU throttling stand in for LPM? Yes, at rate 2, for blocks of work (Observed)

Self-driven runs of the same build (`scratch/probe/results/q5.md`, part a; from `q4-*.jsonl` and `q5thr-off-{1,2}.jsonl`, `Emulation.setCPUThrottlingRate` set through Electron's `webContents.debugger`):

| Step | LPM off, rate 1 | LPM off, rate 2 | LPM off, rate 3 | **LPM on**, rate 1 | rate 2 minus LPM on |
|---|---|---|---|---|---|
| Revisit switch (ms) | 32 | 35 | 32 | 32 | +3 (+1 … +5) |
| First visit, later Sessions | 38 | 41 | 48 | 40 | +1 (−3 … +7) |
| First visit after start | 71 | 85 | 122 | 88 | −3 (−8 … +1) |
| Heavy screen, first open | 352 | 654 | 849 | 659 | −5 (−11 … +12) |

- **Rate 2 on AC matches LPM** within 5 ms for every step that is CPU work. Rate 3 overshoots.
- **Frame-paced steps do not move** under either, which is the right behaviour: they are bound to the 16.7 ms rhythm.
- **Limits** (Inferred): throttling slows only the page's main thread. It does not slow the start (main process, GPU process, the Host) nor the GPU. On this Mac, LPM made the start 77 % slower (section 2), so the start budget needs its own number, or a run on a real Mac in LPM. CI machines differ from an M4; the rate that matches LPM must be calibrated once per machine type by running the heavy screen at rate 1 and 2 and comparing with this table.

### Proposed budgets (Inferred from these numbers)

Each with: what is measured, the limit, and the margin over the run-to-run spread I saw. All "at rate 2" mean: CPU throttling rate 2 on AC power, measured with Playwright on the packaged app, median of at least 3 launches.

| Budget | Limit | Measured today (rate 2 or LPM) | Spread seen |
|---|---|---|---|
| Switch to a Session already in memory, input to painted result | ≤ 2 frames: 40 ms at 60 Hz | 25–35 ms | ±4 ms |
| Switch to a Session not yet loaded (first visit, not the first after start) | ≤ 80 ms | 41–66 ms | ±20 ms |
| First Session after start | ≤ 120 ms | 85–111 ms | ±19 ms |
| Any input: no long animation frame | none over 50 ms between the input and the painted result, for switches, menus, palette, typing | 0 for switches and typing | – |
| Opening any screen: first content | ≤ 100 ms; the heavy part may follow in pieces under 50 ms | heavy screen today 654–669 ms in one block: **fails**, on purpose | ±6 ms |
| Typing while three Sessions stream: key to next frame | p95 ≤ 20 ms | 17.6 ms (LPM) | ±0.9 ms |
| Streaming three Sessions: dropped frames | frames over 50 ms: 0; over 20 ms: < 1 % | 0 and 0 % | – |
| Start to interactive, cold, on AC without throttling | ≤ 360 ms | 315–324 ms | ±13–21 ms |

How such a check could run (Inferred): a small Playwright script, like `pw-check.mjs`, as a test before every commit on the developer's Mac and in CI on macOS, with the median of 3 launches per step against the limits. Limits above the spread by at least the spread itself, so that a pass or a fail is not chance. The numbers come from the experiment app; the real Bench will need its own calibration run once its screens exist.

---

## 6. What I could not establish, and what I tried

- **Why LPM slows blocks of work and not short bursts.** Observed in all three apps; the mechanism (how far macOS lowers the cores' speed, and how fast they speed up) I did not measure. `powermetrics` needs `sudo`.
- **T3's hover prefetch in the installed version.** Read in `main`; not watched in 0.1.15.
- **Where T3's 26 ms of "unattributed task time" goes.** The trace has no finer events; a CPU profile with source maps (T3's own `--trace`) would show it.
- **Script attribution of long animation frames.** The browser reported no script entries in any app (custom `t3code://` and `file://` pages), so the split between script and layout comes from the CDP trace for T3 and is not available per step for the probe.
- **Orca's streaming answer.** Not measured (section 1). Orca's thread or workspace switching with real data: it had only one workspace.
- **Battery power.** Every measurement ran on AC with LPM forced on. LPM on battery may differ further (other power limits); not measured.
- **The first-visit cost in the probe** (about 30 ms extra after start): not grammar loading (warm-up test); the cause is not established.
- **A real Bench.** The experiment app has no tool cards, diffs or permission prompts. A real Session view does more work per switch; the budgets need a calibration run on the real app.
- **The evening recheck of 9 December** (548 ms on AC): it does not fit an LPM-off run; its power state is not recorded.

---

## 7. Everything I did outside the scratch folder, and what I left on the machine

**System settings**
- **Low Power Mode** switched about 20 times between "Immer" (always) and "Nur im Batteriebetrieb" (only on battery) in System Settings > Battery, through the accessibility interface (cua-driver), from 17:07 to 19:15. No password was asked. **Set back to "Nur im Batteriebetrieb" at 19:15**; checked with `pmset -g custom`: battery `lowpowermode 1`, AC `lowpowermode 0`. System Settings was quit afterwards.
- Each switch brought System Settings to the front for a few seconds and then re-activated the previous app with `open -b`. T3 Code and Orca came to the front when I launched them.

**T3 Code** (`~/.t3/`, Daniel's data)
- Started and quit 6 times with `--remote-debugging-port=9333` (bound to 127.0.0.1) and two Chromium background flags. Quit with SIGTERM. Not running now.
- **Records it wrote:** a project "t3-project" for `scratch/t3-project/` (added with `t3 project add`, id `5d1c57b1-…`) and a thread "feel-test-1" in it with 7 turns by Claude Haiku 5.5 on Daniel's Claude account (1 `t3 thread start`, 6 `t3 thread send`; prompts asked for explanations without tools). Both are in T3's database (`~/.t3/userdata/statev2.sqlite`) and its thread caches. I did not remove them: T3 has a `t3 project remove`, but removing the project may also need the thread archived; Daniel can delete both in the app.
- **Daniel's threads:** six of his existing threads were opened read-only, many times, which may have changed their "last visited" state. Nothing was typed or sent in them.
- Opened and closed the command palette, the model menu, the Settings dialog and its "Appearance" section; changed no setting. Typed text into my own thread's composer and deleted it each time.
- T3 wrote its normal logs under `~/.t3/userdata/logs/`.

**Orca** (`~/Library/Application Support/orca/`)
- Started and quit 5 times with `--remote-debugging-port=9334`. Its background daemon was running before I started and was left running. The Orca app is not running now.
- **First-run choices made by me:** "Später einrichten" (set up later) in the welcome dialog, "Got it" on the card-customisation tip, "Später" on the GitHub-star notice, "Tour überspringen" (skip tour). After the dialog Orca showed a "Claude Chat" tab in the home workspace; it stays. Opened the Settings page; changed nothing. Typed text into the chat composer and deleted it; nothing was sent.

**Probe apps**
- Ran the earlier probe's packaged `base` app about 245 times (from `~/Projekte/dm_bench-check/stack/build-tool-scratch/out.noindex/`, unchanged; results in my scratch folder, not there).
- My builds `probe-feel` and `probe-feel2` wrote `~/Library/Preferences/dev.dmbench.probe.feel.plist` and `….feel2.plist`; **deleted at 19:17**. The `dev.dmbench.probe.{base,ev,forge}.plist` files dated 9 December 19:14 are not mine and were left.
- No keychain items: checked `probe-feel`, `probe-feel2`, `probe-base Safe Storage`, none exist. No crash reports from today's runs in `~/Library/Logs/DiagnosticReports/`.
- Playwright's Electron launches used temporary folders `$TMPDIR/feel-pw-*`, removed by the script.

**Other**
- `git pull` in `~/Projekte/dm_bench-reference/t3code` (a39ddcb → 098e018d) and `orca` (958777c → 6d91bf33).
- pnpm installed `playwright-core` 1.65.2 and `ws` 8.23.1 into `scratch/tools/` and the probe's packages into `scratch/probe/` (from the store; the store may have received `playwright-core`).
- cua-driver sessions `feel-inv` and `feel-lpm-*` (ended by themselves).
- No processes of mine are left running (checked with `pgrep`).

**Left in the scratch folder** `~/Projekte/dm_bench-check/feel/scratch/` (1.3 GB): `probe/` (source copy, two built apps in `out.noindex/`, 557 MB, node_modules 154 MB, results), `tools/` (measuring scripts, `lpm.sh`), `t3-project/` (the test project), `results/` (T3, Orca and Playwright results), `logs/`, `shots/` (screenshots of System Settings, T3's settings dialog, and Orca's window showing the home folder; the two T3 screenshots that showed thread titles were deleted). `shots/batt-1.png` (17:00) is not mine. Deleting the folder removes everything except the T3 and Orca records listed above.
