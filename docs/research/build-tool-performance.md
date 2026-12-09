# Which Electron build gives the fastest running app, and what each security setting costs

> **Note from the session that commissioned this probe (9 December 2026).** The scratch folder named below is outside the repo; its `results/` folder holds the raw data behind every table. The decision this probe served is recorded in ADR 0010. Section 5 is the record `CODING_STANDARDS.md` ("Electron") asks for: each security item measured switched on against switched off.
>
> The commissioning session rechecked the start comparison in the evening with the command of section 9 (8 rounds, load 3 to 4). Interactive, cold: 548 ms (own scripts), 542 ms (Forge), 556 ms (electron-vite). Warm: 535, 532 and 548 ms. Forge equals own scripts within the noise floor; electron-vite is +13 ms warm (95% interval +5 to +20, at the edge of this short run's floor of ±13). This agrees with the report. The scenarios, CPU and memory were not rerun.

Probe run on 9 December 2026, 07:46–11:18, report finished 19:10. MacBook Air M4, 24 GB, macOS 27.2.1, built-in display at 60 Hz. Electron 45.6.1 (45.6.2 came out 8 hours before the run; I kept 45.6.1 because of the 24-hour release-age rule in the earlier scratch projects).

Labels: **Observed**: I ran it and saw it. **Read**: source code or documentation (path given). **Inferred**: my conclusion.

Scratch folder: `~/Projekte/dm_bench-check/stack/build-tool-scratch/` (called `scratch/` below). Every table names its result file in `scratch/results/`.

---

## 1. Answer first

**The build tools do not make the running app faster or slower. Only their default settings do.**

- **Own scripts and Electron Forge 8 run equally fast.** Scrolling, streaming, typing, CPU and memory show no measurable difference. At start, Forge was 7 ms slower to "interactive" on a cold start, in one of two clean batches. That is 1.3 % and just above the noise floor of ±5 ms. Warm starts show no difference (Observed, `start-2.md`, `start-1.md`).
- **electron-vite 6 with its defaults is 15–18 ms (about 3 %) slower to interactive and uses 5 MiB more memory.** This repeated in all three batches (Observed). The cause is a setting, not the tool. electron-vite leaves the renderer **unminified** by default (Read: `ev/node_modules/electron-vite/dist/chunks/lib-DoUt4oMD.js:595`, `minify: false`). The own-scripts build with minify switched off shows the same cost: +18 ms, +5.3 MiB, and the same +4 ms WebSocket connect delay (Observed). So electron-vite with `build.minify` switched on should match the others (Inferred; I did not build that variant).
- **Rsbuild (Rspack) for the renderer** runs as fast as Vite. The only difference is +1.1 MiB renderer memory at idle (Observed).
- **During use, all tools are the same.** Frames, input latency and CPU show no difference between any two tools. They load the same React, Streamdown and Legend List code; only the packaging around it differs.

**How sure:** sure on the direction, with small margins.
- Start times come from three interleaved batches of 20 cold and 20 warm starts each.
- Frames, CPU and memory come from 5 full runs of 55 seconds per variant, in two batches.
- The A/A check (the same build measured against itself) sets the noise floor: ±3 to ±8 ms for start in the quiet batch.
- The electron-vite gap stayed above the floor in every batch. The Forge gap of 7 ms passed the floor once and stayed within it the other times.

**Settings that do make a difference** (any tool can carry them):

| Setting | Effect | Size |
|---|---|---|
| Code splitting against one big chunk | One chunk is slower | +65 to +71 ms to interactive, +37 MiB at idle, +23 ms of long tasks while scrolling |
| Minify | Unminified is slower | +10 to +18 ms (warm), +31 ms (cold), +5 MiB |
| Lazy Shiki languages against loading them all at start | Eager is slower to start but leaner later | +12 ms start, +3 MiB idle; then −22 MiB after streaming and −0.3 s CPU while scrolling |
| Custom `app://` protocol with V8 code cache, against `file://` | The protocol is slower here | +19 to +21 ms first paint, +7 MiB |
| asar, ESM main, Node compile cache | No measurable difference | – |

**Security settings: none of them makes the app slower in use or at start.** One is the reverse: the renderer **sandbox** makes the app **faster**. Switching it off costs 47–67 ms at start and 6 MiB. Two have a cost outside the running app:
- **ad-hoc code signature:** +0.8 s on the first launch after install;
- **cookie-encryption fuse:** a keychain item, and a password prompt when the signature changes.

Details in section 4.

---

## 2. What I built and how I measured

### The probe app (Observed: built and run)

One source tree, `scratch/src/`, shared by every variant.

- **Main** (`src/main/main.ts`):
  - opens one 900×700 window, with `show: false`, then `showInactive()`;
  - always on top in the bottom-right corner, also over full-screen Spaces;
  - `app.setActivationPolicy("accessory")`, so the app never takes focus;
  - starts the Host as a `utilityProcess`;
  - collects `app.getAppMetrics()` and `footprint`;
  - writes one JSON file to `$PROBE_OUT` and quits.
- **Host** (`src/host/host.ts`):
  - plain Node, no Electron import, built with `ws`;
  - listens on 127.0.0.1 on a random port;
  - checks a per-launch token and the Origin at the HTTP upgrade;
  - sends a seeded synthetic conversation (`src/host/conversation.ts`).
- **Renderer** (`src/renderer/`):
  - React 19.3.1, Tailwind 4.3.5, Zustand 5.1.0 vanilla stores (one per Session);
  - Streamdown 2.8.1 with `@streamdown/code` 2.0.1 (Shiki 4.6.1, JavaScript regex engine), Legend List 3.9.4 (`@legendapp/list/react`);
  - text pieces flushed to the store at most once per animation frame;
  - a strict Content-Security-Policy in a `<meta>` tag.
- **Preload:** one exposed function, `bench.call`.
- **Toolchain:** TypeScript 7.0.2 (`tsc -p .` clean), Vite 8.4.2, Rolldown 1.4.0.

### Scenarios (the app drives itself)

1. **Start:** spawn → Electron `ready` → first paint (the `paint` entry) → interactive (React mounted, WebSocket open, snapshot rows painted).
   - **Cold** means a fresh user-data folder.
   - **Warm** means a user-data folder already used three times.
2. **Long history:** 2,000 messages, with about 790,000 px of content. The mix is prose, code blocks in 8 languages, and 6 tool outputs of 1,500 lines. The list is scrolled by program at a fixed 40 px/ms from top to bottom, about 19.7 s.
3. **Streaming:** a 20-second answer at 80 pieces per second, with markdown and code. Two more Sessions stream in the background at the same rate.
4. **Typing during streaming:** 80 key events, sent through `webContents.sendInputEvent` every 110 ms, into a textarea while three Sessions stream for 10 s.
   - Measured: the time from `keydown.timeStamp` to just after the next painted frame (rAF, then a task);
   - also the Event Timing API `duration`.
5. **Bridge micro-benchmark:** 10,000 synchronous preload calls, and 1,000 IPC round trips.

### Method

- **Interleaving:** `scripts/run.mjs` shuffles the variant order each round.
- **Warm-up:** every variant gets three unrecorded warm-up launches first. A never-run binary pays a one-off macOS first-launch cost of about 2.4 s (Observed).
- **Noise floor:** `base` and `base-AA` are the same build, measured as two variants.
  - For every metric, the floor is the larger end of the 95 % bootstrap interval of the median difference between them.
  - A difference counts only if its own 95 % interval excludes zero **and** it is larger than that floor. Otherwise the tables say "no measurable difference" (`scripts/analyze.py`).
- **Focus:** the frontmost app was recorded before and after every one of the 2,140 launches. The probe was never frontmost (Observed in every result row).
- **Painting:** about 59.6 frames per second were produced in every scenario, for example 1,178 frames in 19.75 s. The window was really painted.
- **Load:** the load average was recorded per round. A round taken while Chrome used 400 % CPU was repeated and replaced (`full-2c` = `full-2` without round 5, plus `full-2r`).
- **Frames over 16.7 ms:** the display runs at 60 Hz, so this column also counts normal 16.8–18.7 ms vsync jitter (p95 is 18.6 ms everywhere). The columns "over 20 ms" and "over 50 ms" count real dropped frames.

### Batches

| Batch | When | Runs | Load avg (1 min) median / max | Frontmost app | Used for |
|---|---|---|---|---|---|
| `aa-dialog` | 08:17–08:19 | 20 + 1 full | 2.7 / 3.1 | SecurityAgent (keychain dialog) | A/A check with the dialog on screen |
| `start-1` | 08:20–08:36 | 880 | 3.5 / 7.4 | Ghostty, Chrome, one other app | Start, all 21 variants |
| `full-1` | 08:38–10:19 | 110 | 2.1 / 3.5 | Ghostty, Chrome | Scenarios, all 21 variants |
| `start-2` | 10:21–10:25 | 200 | 2.8 / 4.2 | Chrome | Start, the 4 tools + A/A |
| `full-2c` | 10:25–10:54 | 25 | 1.8 / 3.0 | Chrome | Scenarios, the 4 tools + A/A |
| `start-3` | 11:01–11:18 | 920 | 2.9 / 3.9 | "Problembericht" window | Warm-start repeat of everything; cold numbers disturbed (section 7) |

---

## 3. Table A: the build tools

Measured on the packaged `.app`, never from a dev server.

**How each was built** (Observed: built; configs in the scratch folder):

1. **Own scripts** (`scripts/build-own.mjs`, about 110 lines):
   - Vite 8 builds the renderer;
   - Rolldown 1.4 builds main, preload and Host as CJS, minified;
   - `@electron/packager` 20.3.1 packages with asar.
2. **Electron Forge 8.0.1** with `@electron-forge/plugin-vite` (`scratch/forge/`), template defaults. That includes the template's `FusesPlugin` set: RunAsNode off, cookie encryption on, NODE_OPTIONS off, inspect flags off, asar integrity on, only-load-from-asar on.
3. **electron-vite 6.0.0 + electron-builder 26.18.0** (`scratch/ev/`), template defaults.
   - Why electron-builder: electron-vite has no packaging, and its official scaffold uses electron-builder (`"build:mac": "electron-vite build && electron-builder --mac"`). Read: `alex8088/quick-start`, `packages/create-electron/playground/react-ts/package.json`.
   - electron-builder sets no fuses by default (Observed: `@electron/fuses read`).
4. **Rsbuild 2.3.9 (Rspack) for the renderer**, with the own Rolldown scripts for main, preload and Host (`scratch/rsbuild/`, build option `renderer=rsbuild`).
   - Included because it is the one credible non-Vite bundler for a React renderer.
   - **Vite+ excluded:** it wraps the same Vite 8 and Rolldown as the own scripts. T3 uses it as `vp pack` for main. It would produce the same output (Inferred).

Each cell: median, then the difference to own scripts. ▲ = worse above the noise floor, ▼ = better. Sources: `results/start-2.md` (20 cold + 20 warm per variant) and `results/full-2c.md` (5 full runs per variant).

| Metric | Noise floor (A/A) | Own scripts | Forge 8 | electron-vite 6 | Rsbuild renderer |
|---|---|---|---|---|---|
| Cold: Electron ready (ms) | ±3 | 221 (IQR 219–224) | 224 (+3) | 223 (+2) | 227 (+6 ▲) |
| Cold: first paint (ms) | ±8 | 449 (443–454) | 451 (+3) | 450 (+1) | 452 (+4) |
| **Cold: interactive (ms)** | ±5 | 536 (534–539, min 531, max 563) | 542 (+7 ▲) | 551 (+15 ▲) | 540 (+4) |
| Warm: Electron ready (ms) | ±3 | 221 | 225 (+4) | 224 (+3) | 224 (+4 ▲) |
| Warm: first paint (ms) | ±12 | 440 (434–448) | 446 (+6) | 448 (+8) | 450 (+10) |
| **Warm: interactive (ms)** | ±6 | 532 (528–536, min 525, max 544) | 536 (+4) | 551 (+18 ▲) | 536 (+4) |
| WebSocket create → open (ms) | ±0.20 | 20.65 | 21.30 (+0.65 ▲) | 24.60 (+3.95 ▲) | 20.60 |
| Scroll: frames > 16.7 ms (%) | ±2.9 | 21.2 | 23.0 | 20.6 | 21.4 |
| Scroll: frames > 50 ms (%) | ±0.08 | 0.08 | 0.09 | 0.00 | 0.09 |
| Scroll: frame p99 (ms) | ±0.1 | 18.7 | 18.7 | 18.7 | 18.7 |
| Scroll: long tasks, total (ms) | ±2 | 122 | 122 | 122 | 124 |
| Stream: frame p95 (ms) | ±0.5 | 18.6 | 18.5 | 18.5 | 18.5 |
| Stream: frames > 16.7 ms (%) | ±4.0 | 24.7 | 29.1 (+4.3, interval crosses 0) | 25.2 | 25.5 |
| Typing: key → next frame p95 (ms) | ±0.6 | 17.7 | 17.7 | 17.7 | 17.3 |
| CPU, all processes, scroll (s) | ±0.73 | 14.61 | 15.13 | 14.51 | 14.96 |
| CPU, all processes, stream 20 s (s) | ±0.20 | 2.06 | 2.05 | 2.04 | 2.05 |
| Memory, all processes, idle (MiB) | ±0.9 | 171.4 | 172.0 | 176.5 (+5.0 ▲) | 172.2 |
| Memory, renderer, idle (MiB) | ±0.8 | 53.7 | 54.0 | 58.2 (+4.5 ▲) | 54.7 (+1.1 ▲) |
| Memory, all, after streaming (MiB) | ±5.3 | 386.7 | 381.9 | 388.1 | 381.9 |
| `.app` size on disk (MiB) | – | 262 | 262 | 271 | 263 |
| Build + package time (s), secondary | – | 3.5–4.9 | 5.2 | 1.2 + 4.5 = 5.7 | 6.2 (one run) |

**Repeats:**
- `start-1.md` (noisier, floor ±29/±23):
  - Forge: +16 cold, +13 warm. Both are within the floor.
  - electron-vite: +18 cold, +14 warm. Above zero, but within the floor.
- `start-3.md` warm (floor ±8):
  - electron-vite: +17 ▲.
  - Forge: no difference.
  - Rsbuild: −3.
- `full-1.md` (all variants, 5 runs): Forge and electron-vite equal to own scripts in every frame and CPU metric. electron-vite idle memory +4.9 MiB ▲.

**Why electron-vite is slower** (Read, then Observed):
- electron-vite's renderer defaults are `minify: false` and `modulePreload: { polyfill: false }`. Main and preload are also unminified (`lib-DoUt4oMD.js:359`, `:466`, `:595`).
- Its renderer entry chunk is 2.67 MB, against 1.17 MB for the own scripts and Forge (Observed: file sizes).
- The own-scripts build with `minify=false` has a 2.67 MB entry and the same costs: +18 ms warm interactive, +5.3 MiB idle, +4.05 ms WebSocket connect (Observed).
- Forge minifies main and preload (`minify: command === 'build'`, Read: `plugin-vite/dist/config/vite.base.config.js`), and its renderer keeps Vite's default (minified).

**Not explained:** Forge's +0.65 ms to open the WebSocket (Observed in two batches). Its Host bundle is minified like the own one. It is under 1 ms and outside the deciding scenarios.

**Per-process baseline** (own scripts, `full-1.md`, median of 5):

| Process | Memory idle (MiB) | Memory after streaming (MiB) | CPU scroll (s) | CPU stream (s) | CPU typing (s) |
|---|---|---|---|---|---|
| Renderer | 53.6 | 117.0 | 10.03 | 0.92 | 0.81 |
| GPU | 46.4 | 197.8 | 4.45 | 0.23 | 0.36 |
| Main | 39.8 | 39.8 | 0.02 | 0.00 | 0.12 |
| Host | 18.9 | 19.6 | 0.00 | 0.66 | 0.34 |
| All (incl. network service) | 165.8 | 380.9 | 14.47 | 2.04 | 1.75 |

Memory is `phys_footprint` from `footprint`; CPU is `cumulativeCPUUsage` from `app.getAppMetrics()`.

**Typing:**
- Key → next painted frame: p50 9.6 ms, p95 17.6 ms.
- Event Timing `keydown` duration: 32 ms in every variant. The API rounds to 8 ms and measures the synthetic input path, so it shows no difference between variants.
- All 80 key events arrived in every run.

---

## 4. Table B: settings any tool can carry

Measured on the own-scripts build, one change at a time.

Sources:
- `results/start-1.md`: floors ±29 cold interactive, ±23 warm interactive, ±16 warm first paint.
- `results/start-3.md`: warm only, floor ±8 interactive, ±15 first paint.
- `results/full-1.md`: 5 runs each.

Cells give the difference to the base build. Base: warm interactive 544 / 535 ms, idle 165.8 MiB.

| Setting (change from base) | Warm interactive start-1 / start-3 (ms) | Cold interactive start-1 (ms) | Warm first paint (ms) | During use (`full-1`) | Idle memory (MiB) | Verdict |
|---|---|---|---|---|---|---|
| asar off | −7 / +4 | +19 | −6 | no difference | −0.5 | **No measurable difference.** `.app` +3 MiB |
| minify off | +10 / **+18 ▲** | **+31 ▲** | −2 | no difference in frames; WebSocket +4.05 ms ▲ | **+5.3 ▲** | **Minify helps** |
| one chunk instead of code splitting (10.7 MB single file) | **+65 ▲ / +71 ▲** | **+68 ▲** | −4 | scroll long tasks +23 ms ▲, frames > 50 ms +0.09 pp ▲, after streaming +30.7 MiB ▲, WebSocket +8.7 ms ▲ | **+36.7 ▲** | **Code splitting clearly better** |
| main as ESM (`.mjs`) instead of CJS | +3 / +6 | +16 | −3 | no difference | +0.8 | **No measurable difference** |
| Node compile cache (`module.enableCompileCache`) for main and Host | +0 / +3 | +4 | −0 | no difference | −0.2 | **No measurable difference.** Main and Host are small here |
| `app://` custom protocol with `codeCache: true` instead of `file://` | +20 / **+11 ▲** | +0 | **+19 ▲ / +21 ▲** | main CPU in streaming +0.05 s ▲ (protocol handler) | **+7.1 ▲** | **Slower here** |
| Shiki: languages bundled and loaded at start, instead of lazy per-language imports | +12 / **+13 ▲** | +23 | −0 | scroll long tasks +21 ms ▲; scroll CPU −0.33 s ▼; after streaming −21.8 MiB ▼ | **+2.8 ▲** | **Lazy is better for start; eager is leaner during use.** Mixed |
| Rsbuild instead of Vite for the renderer | see table A | | | | +0.8 (renderer +1.1 ▲) | No measurable difference in time |

**Code cache, Observed:**
- With `file://`, Chromium wrote only 8 KB to `Code Cache/js` after four launches.
- With `app://` and `codeCache: true`, it wrote 860 KB.
- So `file://` pages get no V8 code cache. Even so, at this bundle size the protocol handler costs more than the cache saves.

**Not measured:**
- electron-vite's `bytecodePlugin` (V8 bytecode for main and preload);
- a V8 snapshot (`LoadBrowserProcessSpecificV8Snapshot`).

I spent the time on part C and the repeat batches instead. Main and preload are tiny here, and the Node compile cache, which covers the same main-process code, showed nothing. So bytecode for main is unlikely to matter at this size (Inferred, not measured).

---

## 5. Table C: security settings

Each setting on against off, same base. Sources:
- `results/start-1.md`;
- `results/start-3.md` (warm);
- `results/full-1.md`;
- `results/first-launch.jsonl`;
- the Host micro-benchmark (`scripts/hostcheck-bench.cjs`, run by hand, output in section 5.1).

The reference is the base build: sandbox on, contextIsolation on, nodeIntegration off, webSecurity on, CSP on, token and Origin check on. For the fuses, the reference is the same build ad-hoc signed (`adhoc`), because flipping fuses requires re-signing.

| Setting | Comparison | Start (ms) | Frames, CPU, memory in use | Verdict |
|---|---|---|---|---|
| Renderer `sandbox` | off against on | **Off is slower:** warm first paint +65 ▲ / +66 ▲, warm interactive +67 ▲ / +59 ▲, cold interactive +47 ▲ | idle memory +5.7 MiB with it off ▲; frames no difference | **Sandbox on is faster** |
| `contextIsolation` | off against on | −0 / +4 | no difference | **No measurable difference in the app.** Bridge: 10,000 calls 6.3 ms with it on, 0.3 ms off (+0.6 µs per call); 1,000 IPC round trips 62.4 against 61.0 ms (no difference) |
| `nodeIntegration` | on against off (both with sandbox off, because Electron forces that) | −8 / +1 | no difference | **No measurable difference** |
| `webSecurity` | off against on | +10 / +2 | no difference (with it off, scroll frames > 20 ms were 0.26 pp worse) | **No measurable difference** |
| Content-Security-Policy | without against with | +15 / +1 | no difference; 0 CSP violations in every run | **No measurable difference** |
| WebSocket token + Origin check | without against with | +6 / +2 | connect 20.75 against 20.85 ms (no difference) | **No measurable difference** |
| Forge's template fuse set, without cookie encryption | against ad-hoc | −0 / +1; cold +7 | no difference | **No measurable difference** |
| `EnableEmbeddedAsarIntegrityValidation` alone | against ad-hoc | +3 / +1 | no difference | **No measurable difference** |
| `OnlyLoadAppFromAsar` alone | against ad-hoc | −7 / +2 | no difference | **No measurable difference** |
| `EnableCookieEncryption` alone | against ad-hoc | −3 / +1 | IPC 1,000 round trips +3.4 ms, just over a floor of ±3.0 in 5 runs (not robust); everything else no difference | **No measurable time cost.** Visible keychain cost (below) |
| Ad-hoc signature of the whole bundle | against linker-signed only (packager's default) | steady state +4 / +4 | no difference | **First launch after install: +0.78 s** (below) |
| Developer ID signing and notarisation | – | – | – | **Not testable here**: no signing identity on this Mac (`security find-identity`: 0 valid identities) |

### 5.1 Costs nothing measurable

- `contextIsolation` on: 0 ms at start, and no frame, CPU or memory difference. It costs 0.6 µs per bridge call, and the DM Bench Client talks to the Host over the WebSocket, so the bridge is not on the hot path.
- `nodeIntegration` off: 0 ms.
- `webSecurity` on: 0 ms.
- Content-Security-Policy: 0 ms, and no violations.
- WebSocket token and Origin check:
  - in the app: 0.1 ms on connect (no difference);
  - micro-benchmark of the real Host bundle, 2,000 connections, three pairs: p50 0.558 against 0.556 ms.
- Forge's fuse set without cookie encryption: 0 ms.
- Asar integrity validation alone: 0 ms.
- `OnlyLoadAppFromAsar` alone: 0 ms.
- Cookie encryption: 0 ms in start and frames.
- The whole Forge build, which carries the full template fuse set including cookie encryption: equal to own scripts (table A).

### 5.2 Costs something

- **Renderer sandbox: none.** It saves time. Switching it off costs +47 to +67 ms at start and +5.7 MiB.
  - Likely reason: an unsandboxed renderer boots a full Node environment for the preload (Inferred).
  - T3 and Orca both keep it on (Read).
- **Ad-hoc signature of the bundle: +0.78 s on the first launch after copying or installing.** After that, nothing.
  - Interactive after a fresh copy: linker-signed 3,027 ms, ad-hoc 3,805 ms (medians of 4).
  - Second launch: 550 ms both (Observed, `results/first-launch.jsonl`).
  - The ad-hoc bundle signature seals 326 resource files that macOS checks on first launch (Inferred).
  - Every never-run copy pays about 2.4 s even unsigned; the ad-hoc seal adds 0.8 s.
  - A Developer ID signed and notarised build was not testable.
- **Cookie encryption: no time cost, but a cost the user sees.**
  - The fuse made the app create a login-keychain item named "<product> Safe Storage" (Observed: `probe-base Safe Storage` and `probe-cookie-enc-1 Safe Storage` were created).
  - After I rebuilt `probe-base`, the new binary had a new ad-hoc signature. macOS then showed a keychain dialog asking whether "probe-base" may use that item. It asked for the login password (Observed, 08:15).
  - Not explained: the Forge build, which carries the same fuse, never created an item in about 100 launches (Observed: no `probe-forge Safe Storage`).
  - **For a real user** (Inferred): the keychain grants access by the app's code signature.
    - With Developer ID signing, updates signed by the same team keep the same signing requirement and should not prompt.
    - An ad-hoc signed build, or one signed by a different identity, changes that requirement on every update. The user would see this password dialog after every update.
    - Clicking "Deny" would leave the app without its stored key, so stored cookies and encrypted storage could not be read. I did not test Deny.

---

## 6. What T3 Code and Orca do

Read, at T3 `a39ddcb` and Orca `958777c` after `git pull` this morning; the installed apps were also inspected.

### T3 Code (installed 0.1.15, Electron 44.10.1 in source)

- **Build** (Read: `apps/desktop/vite.config.ts`):
  - Vite+ `vp pack` (tsdown on Rolldown) builds main, workers, boot, preloads, all as CJS;
  - `outputOptions: { codeSplitting: false }` for main;
  - tree-shaking hints (`moduleSideEffects: false` for its contracts and client-runtime packages), to keep unused code out of boot;
  - every sandboxed preload is self-contained.
- **Packaging:** electron-builder 26.16.1 (`scripts/build-desktop-artifact.ts`).
- **Start-up measures** (Read):
  - **Node compile cache:** `boot.cjs` requires `compileCache.cjs` (`NodeModule.enableCompileCache` into `$TMPDIR/t3code/compile-cache`), then `main.cjs`.
  - A **prepared server compile cache** is generated in `afterPack` (`scripts/prepare-server-compile-cache.cjs`) and shipped. Observed: `Contents/Resources/server-compile-cache` in the installed app.
  - The renderer is served over a **custom protocol with `codeCache: true`**, with the CSP set as a response header (`apps/desktop/src/electron/ElectronProtocol.ts:116–127`, comment: "Custom schemes must opt into V8 caching").
  - The window starts `show: false` with a background colour, and is revealed on `ready-to-show`.
  - `backgroundThrottling: false`, because "Hidden-renderer throttling stalls first paint" (`src/window/DesktopWindow.ts:509–527`).
- **Security:**
  - `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false` (`DesktopWindow.ts:520–522`).
  - Fuses: only `enableNodeCliInspectArguments: false`. RunAsNode stays on, because "the app starts its server, helpers and the `t3` shim by running this binary as Node" (`build-desktop-artifact.ts:2836–2843`).
  - Installed app (Observed: `@electron/fuses read`): RunAsNode on, NODE_OPTIONS on, inspect off, asar integrity off, only-from-asar off.
  - Hardened runtime, Team ID ARK85ZXQ4Z.

### Orca (installed 1.4.299)

- **Build:** electron-vite ^6 (`electron.vite.config.ts`).
  - Main is CJS and minified with `oxc`, with hidden source maps.
  - It uses its own chunk grouping with a **chunk budget guard** (`config/build-plugins/main-chunk-groups.ts`, `main-chunk-budget-guard.ts`), and bundles chosen main dependencies (`bundled-main-dependencies.ts`).
  - The renderer is minified with `oxc`, target es2020, `modulePreload: { polyfill: true }`.
  - So Orca **switches minify on explicitly**, the setting electron-vite leaves off by default.
- **Packaging:** electron-builder, hardened runtime for releases (`config/electron-builder.config.cjs:932`).
- **Start-up measures:**
  - The window starts `show: false` (`src/main/window/createMainWindow.ts:136`).
  - The renderer is loaded with `loadFile` (`file://`), so it gets no V8 code cache (Inferred from my code-cache observation).
  - It uses the Node compile cache only for its separate daemon, in managed slots: "Cache only in managed slots: packaged-app writes break signatures" (`src/main/orcad/runtime-launch/orcad-compile-cache.ts`).
- **Security:**
  - `sandbox: true` in every window (`createMainWindow.ts:167`, `dashboard-popout-window.ts:131`, `workspace-space-window.ts:67`).
  - The CSP `<meta>` is relaxed in development; the comment says "electron-vite injects a stricter policy for production builds" (`src/renderer/index.html`).
  - Installed app (Observed): all fuses at Electron defaults (RunAsNode on, no asar integrity), hardened runtime, Team ID 6CX3WHS9HZ.

**Neither app uses the fuses of Forge's template.** Both keep the sandbox on, both start the window hidden, and both minify (Read and Observed).

---

## 7. What I could not establish, and what I tried

- **Development build and reload time:** not established.
  - `electron-vite dev` started its dev server in about 3 s. The probe then could not run, because my own CSP (`connect-src ws://127.0.0.1:*`) blocked Vite's hot-reload WebSocket to `ws://localhost:5173` (Observed in the console log). This confirms that the dev renderer needs a dev-only CSP allowance (client-stack area 9).
  - Three of these dev launches crashed under `timeout` and wrote macOS crash reports; that crash dialog then disturbed `start-3` (next item). I stopped there.
  - `electron-forge start` was not tried.
- **`start-3` cold starts:** disturbed. A macOS "Problembericht" (problem report) window, caused by those crashes, was frontmost for the whole batch. In it, every separately built `.app` started about 110 ms slower cold, while the base binary and its runtime-flag variants did not change. I cannot explain this, so I do not use `start-3` cold numbers. Its warm numbers repeat `start-1` closely (Observed). The window was gone by 19:08; I did not close it.
- **Electron-vite's `bytecodePlugin` and a V8 snapshot:** not measured (section 4).
- **Developer ID signing and notarisation:** no identity on this Mac.
- **Why Forge's build never created a keychain item** while two other builds with the same fuse did: not explained.
- **Forge's extra 0.65 ms WebSocket connect:** not explained.
- **Scale:** one machine, at 60 Hz. A 120 Hz ProMotion display halves the frame budget. These tool differences would not change, because the tools run the same code during use (Inferred); the absolute frame numbers would.
- **Measurement artefact:** Legend List logs "ResizeObserver loop completed with undelivered notifications" in every scroll run. This is a console message, not a failure.

---

## 8. Everything I did outside the scratch folder, and what is left

**Keychain:**
- **The keychain dialog**, from about 08:15 to 08:19: a SecurityAgent dialog asked whether "probe-base" may use the item "probe-base Safe Storage", caused by my rebuilt cookie-encryption binary.
  - I stopped the probe, did not click, and asked the parent.
  - Daniel answered it by typing his password; access was **allowed** (once or always is not known).
  - The `aa-dialog` A/A check ran with the dialog on screen. Its numbers matched the later quiet batches.
  - After that, cookie encryption was measured in exactly one uniquely named build (`cookie-enc-1`), never rebuilt.
- **Keychain items I created, all deleted**, with `security delete-generic-password -s "<name>"` and no prompt:
  - `probe-base Safe Storage`: created 08:06, deleted at about 11:00.
  - `probe-cookie-enc-1 Safe Storage`: created in `start-1`, deleted at about 11:00, re-created by the `start-3` runs, deleted again at 19:10.
  - Checked afterwards: no `probe-…` item remains. The `t3code` and `orca` "Safe Storage" items from 8 December are not mine and were left.

**Removed by me:**
- `~/Library/Preferences/dev.dmbench.probe.*.plist`: 12 preference files the probe apps wrote, deleted twice (the last time 19:10). 0 remain.
- `~/Library/Application Support/probe-ev` (from the dev attempt).
- `/tmp/evdev.json` and `/tmp/fp.json`.
- Six crash reports from my dev attempts in `~/Library/Logs/DiagnosticReports/` (`Electron-2026-12-09-1057*.ips`, `timeout-2026-12-09-1057*.ips`).

**Changed outside the scratch folder:**
- `git pull` in `~/Projekte/dm_bench-reference/t3code` (75d7608 → a39ddcb) and `orca` (cd572e4 → 958777c).
- The pnpm store `~/Library/pnpm/store/v10` received the packages for Forge, electron-builder and Rsbuild. Its size stayed at 5.2 GB, so the growth is under 0.1 GB.
- `~/Library/Caches/electron/` is unchanged (it already held the Electron 45.6.1 zip, 115 MB).

**Left on the machine:**
- **Processes:** none (checked with `pgrep`).
- **Scratch folder** `~/Projekte/dm_bench-check/stack/build-tool-scratch/`: **5.9 GB**.

| Folder | Size | Contents |
|---|---|---|
| `out.noindex/` | 4.5 GB | 24 packaged `.app` bundles plus staging |
| `ev/` | 457 MB | electron-vite project |
| `node_modules/` | 444 MB | own-scripts project |
| `forge/` | 384 MB | Forge project |
| `rsbuild/` | 74 MB | Rsbuild project |
| `results/` | 8.3 MB | all raw `.jsonl` results and the analysis `.md` files |
| `src/`, `scripts/`, configs | small | source and scripts |
| `tmp.noindex/` | 12 KB | – |

The `.noindex` suffix keeps Spotlight from indexing the bundles mid-run. Deleting the whole folder removes everything.

---

## 9. Files behind each table, and how to re-check

| Table | Result files (in `scratch/results/`) |
|---|---|
| A, start | `start-2.md` (main), `start-1.md`, `start-3.md` (warm only) |
| A, scenarios, CPU, memory | `full-2c.md` (main), `full-1.md` |
| B | `start-1.md`, `start-3.md` (warm), `full-1.md` |
| C | `start-1.md`, `start-3.md` (warm), `full-1.md`, `first-launch.jsonl`, the Host micro-benchmark (`scripts/hostcheck-bench.cjs`) |
| Noise floor | the `base-AA` row in every table of these files; `aa-dialog.jsonl` for the check with the dialog on screen |

The raw data for each `.md` is the `.jsonl` of the same name. `scripts/analyze.py start|full <file.jsonl>` regenerates the analysis.

**One command for a short re-check of the start comparison** (own scripts, A/A, Forge, electron-vite; about 2 minutes; the built apps are still in `out.noindex/`):

```
cd ~/Projekte/dm_bench-check/stack/build-tool-scratch && node scripts/run.mjs check-$(date +%H%M) start 5 base,base-AA,forge,electron-vite && python3 scripts/analyze.py start results/check-*.jsonl | grep -A8 "interactive"
```

With 5 rounds the noise floor is wider than with 20. Expect electron-vite to show about +15 ms to interactive and Forge to stay near zero. The Forge build carries the cookie-encryption fuse. It never created a keychain item in this run, but if a keychain dialog appears, it comes from that build.

For a full scenario check, add the scenario run (5 rounds, about 25 minutes):

```
node scripts/run.mjs fullcheck-$(date +%H%M) full 5 base,base-AA,forge,electron-vite && python3 scripts/analyze.py full results/fullcheck-*.jsonl
```

To rebuild everything: `./scripts/build-all.sh`. It does not rebuild the Forge app or the cookie build if they exist, to avoid new keychain prompts.
