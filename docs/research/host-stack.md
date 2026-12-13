# Host stack and Host–Client interface: research for Milestone 1

Researched on 8 December 2026 on Daniel's MacBook. Labels: **Observed** (I ran it; the command and output are given), **Read** (source code, docs or registry metadata; the file or URL is given), **Inferred** (my conclusion from the two). Versions and dates come from the npm registry, GitHub, nodejs.org and releases.electronjs.org, all fetched during this run. Reference clones: `~/Projekte/dm_bench-reference/t3code` at `75d7608` and `orca` at `cd572e4` (both committed 8 Dec 2026). Installed apps: T3 Code (Beta) 0.1.15 on Electron 44.10.1, and Orca 1.4.299 on Electron 45.6.1. Scratch experiments are in `host-scratch/`.

## Summary

| # | Area | Recommendation | Strongest alternative | Reversibility |
|---|---|---|---|---|
| 1 | Database and driver | SQLite through the built-in `node:sqlite` (`DatabaseSync`), plain SQL, numbered migrations tracked in `PRAGMA user_version`, WAL mode. FTS5 later for word search | better-sqlite3 13.2.0 (now N-API, loads in Electron without a rebuild) | Driver: easy if wrapped in one module, because the file format is the same. SQLite itself: hard, so it needs an ADR |
| 2 | How conversations are stored | Rows per message: an append-only table holding each completed Claude Code message unchanged (the JSON as received), keyed per Session by sequence and message uuid. Bench records (Projects, Sessions, permission-request outcomes) go in their own tables. What the UI shows is derived on read | T3-style command → event → projection store | Hard: changing it means migrating data and the "unchanged message" guarantee. Needs an ADR |
| 3 | Transport | WebSocket on `127.0.0.1` from the Host, with a per-launch secret token and an Origin check at the upgrade. The desktop and test Clients use exactly what the phone will use | Electron IPC or MessagePort for the desktop plus WebSocket for the phone (Orca) | Moderate. The phone depends on it, so it needs an ADR (together with area 4) |
| 4 | Contract and runtime checks | Zod 4 schemas in a contract package, validated on both sides, carried by a small hand-written request/response/event protocol over the WebSocket. **Framework or own protocol is Daniel's call** | oRPC contract-first (`@orpc/contract`). It type-checks under our strictest TS 7 settings, but its v2 with an incompatible wire format is in beta | Schema library: moderate. Protocol layer: moderate to hard. ADR together with area 3 |
| 5 | Where the Host runs | Its own Node entry point with no Electron imports, started by Electron's main process as a `utilityProcess` | A child process that runs the Electron binary as Node (`ELECTRON_RUN_AS_NODE`, T3), which conflicts with the security checklist's fuse advice | Easy: only the launcher changes. No ADR now; one when Sessions keep running after quit |
| 6 | Repo layout and package manager | A pnpm 12 workspace: `packages/contract`, `packages/host`, plus the Client package(s) (their split is the Client research's call). Each package has its own tsconfig and dependencies, and dependency-cruiser enforces the boundaries | One package with folders and dependency-cruiser rules (Orca) | Moderate (moving files). Record it in docs; an ADR is optional |
| 7 | Node version | The Host runs on Electron's Node: 24.23.0 in Electron 45.6.1 today, and 26.14.0 when Electron 46 goes stable (scheduled for 5 Jan 2027). Development and test Node use the same major: 24 now, then 26 together with Electron 46 | Develop on Node 26 LTS now while the Host runs on 24 inside Electron | Easy. No ADR |

---

## 1. Local database and driver

**What T3 Code and Orca do**
- **Observed:** both installed apps keep their state in SQLite through `node:sqlite`. Neither bundle contains a better-sqlite3 or libSQL binary: `find "/Applications/<app>/Contents/Resources" -name '*.node'` lists only node-pty, watcher, keyring, ffi and similar modules.
- **Observed:** T3's server process (pid 97401, started by the app) holds `~/.t3/userdata/statev2.sqlite` with `-wal` and `-shm` files open (`lsof -p 97401`). The database reports `pragma journal_mode` = `wal`. It holds about 75 tables, including a migration table `effect_sql_migrations` at migration 133.
- **Observed:** Orca's main process (pid 48334 on my launch) holds `profile-state.db`, `orchestration.db` and `agent-session-domain.db` in `~/Library/Application Support/orca/`, all in WAL mode. Its `node.mojom.NodeService` utility process (pid 48620) also has `agent-session-domain.db` open. `agent-session-journal.db` did not exist yet with no chat started; it is created lazily.
- **Read:** T3 has a `node:sqlite` client for Effect with optional reader and writer worker threads (`t3code/packages/shared/src/nodeSqliteClient.ts`) and 133 migrations (`apps/server/src/persistence/Migrations.ts`, `Migrations/133_*.ts`). Orca wraps `node:sqlite` in a synchronous class with a statement cache, loaded through `process.getBuiltinModule('node:sqlite')` (`orca/src/main/sqlite/sync-database.ts`). It also tracks stalls caused by synchronous calls on the main thread (`enterSyncCall`, from `../diagnostics/main-sync-calls`).
- **Read:** T3 already does word search over messages with FTS5: `CREATE VIRTUAL TABLE orchestration_v2_message_search USING fts5(text, content='', contentless_delete=1, tokenize='trigram remove_diacritics 1')` (`apps/server/src/persistence/Migrations/069_ThreadMessageSearch.ts`). The same definition is in the live database (Observed, schema only).

**Candidates as of 8 Dec 2026**
| Candidate | Latest | Signals | Licence |
|---|---|---|---|
| `node:sqlite` | Built into Node 22.5+. Stability "1.2 – Release candidate" in both the v24.23.0 and v26.14.0 docs ([sqlite.md v26.14.0](https://nodejs.org/docs/v26.14.0/api/sqlite.md)) | Used in production by both reference apps | MIT (Node) |
| better-sqlite3 | 13.2.0, 14 Nov 2026 (npm). Repo pushed 14 Nov 2026, 77 open issues | 13.0.0 (21 Jul 2026) is "the first version … to run on the N-API … prebuilt binaries should theoretically work across different versions of Node.js and Electron", and it drops `prebuild-install` ([release v13.0.0](https://github.com/WiseLibs/better-sqlite3/releases/tag/v13.0.0)). Bundles SQLite 3.54.1 | MIT |
| `@libsql/client` / `libsql` | 0.18.0 (2 Sep 2026); `libsql` latest 0.5.29 (25 Mar 2026), with only `0.6.0-pre.43` since | Turso's attention is on `@tursodatabase/database` 0.8.4 (0.x). The libsql repo is active (pushed 7 Dec 2026) | MIT |

**Fit with our toolchain and Electron**
- **Observed (`host-scratch/sqlite-probe.mjs`):** on Node 26.11.1, `node:sqlite` runs SQLite 3.53.4, with FTS5 (trigram and porter tokenizers both matched), JSON/JSONB, `dbstat`, sessions and `backup()`. It printed no experimental warning. 20,000 JSON row inserts in one transaction took 75 ms on a WAL file.
- **Observed:** inside Electron 45.6.1 (main process, `utilityProcess`, and `ELECTRON_RUN_AS_NODE`), `node:sqlite` works on Node 24.23.0 with SQLite **3.54.1**. So the SQLite version follows the runtime, not our lockfile. Compile options in Electron: `ENABLE_DBSTAT_VTAB ENABLE_FTS5 ENABLE_RTREE ENABLE_SESSION THREADSAFE=1` (`host-scratch/electron-main.cjs`, `run1.log`).
- **Observed:** better-sqlite3 13.2.0, installed by `npm install` with no build step (it ships `prebuilds/darwin-arm64.node`), loaded in Node 26 and in all three Electron 45 contexts **without electron-rebuild**. The classic native-module problem in Electron is gone for this version. It costs a 27 MB package, and packaging must unpack it from the asar (Inferred).
- **Observed (`contract-check/store.ts`):** reading rows from `node:sqlite` type-checks under TypeScript 7.0.2 with our strictest config and `skipLibCheck: false`, with both `@types/node` 26 and 24.19.4. Rows come back typed as `Record<string, SQLOutputValue>`, never `any`, so a Zod parse at the boundary satisfies the `no-unsafe-*` rules (Inferred).
- **Read:** Drizzle 0.45.4 (the stable release) has a `better-sqlite3` driver but no `node:sqlite` one (npm `exports`). Kysely lists node:sqlite only through a community dialect ([dialects.md](https://github.com/kysely-org/kysely/blob/master/site/docs/dialects.md)).

**Recommendation:** use `node:sqlite` behind one small `store` module in the Host: one connection, WAL, `foreign_keys=ON`, and hand-written SQL migrations numbered in files and tracked in `PRAGMA user_version`, all in one transaction at start. Use no ORM. The schema is small (Projects, Sessions, messages), the messages are stored as raw JSON, and FTS5 is raw SQL anyway. Word search later means an FTS5 table over text derived from messages, the way T3 does it. For "watch the store's size", `dbstat` is available in every runtime tested.
**Strongest alternative: better-sqlite3 13.** It is stable rather than a release candidate, and it lets us pin our own SQLite version. It loses because it is one more 27 MB native dependency in the supply chain, and both reference apps chose the built-in module. Its API is close enough that a swap stays inside the `store` module (Inferred). libSQL loses because its value (remote sync and replicas) is not needed by a local single-user Host, and its native package has had only prereleases since March.
**Reversibility:** swapping the driver is easy because the file format is SQLite either way. Choosing SQLite as the store is the lasting part, so it goes in an ADR.

## 2. How conversations are stored

**What T3 Code and Orca do**
- **Read/Observed:** T3 uses commands → events → projections: `orchestration_v2_events` (sequence, event_type, payload_json, `raw_event_id`), plus about 20 `orchestration_v2_projection_*` tables, including `projection_messages` (one row per message with `payload_json` and `search_text`) and `projection_turn_items`. Its docs say the event log keeps "only a bounded replay window, so projections cannot be rebuilt" (`docs/internals/01_architecture.md`, as cited in `docs/research/t3-code.md`). In the live database the events table is empty while the projection tables hold thousands of rows (Observed; counts only). A file `compacted-at-v2` sits beside it. T3 stores normalized items, not the provider's raw messages; it keeps only a `raw_event_id` reference (`packages/contracts/src/baseSchemas.ts:399`, `orchestration-v2/ProviderEventIngestor.ts:203`).
- **Read:** T3 had to rewrite stored data to save space. Migration 133 strips image bytes from stored tool output "so a projection rebuild cannot restore them" (`apps/server/src/persistence/Migrations/133_StripStoredToolOutputImageBytes.ts`).
- **Read:** Orca stores reduced "render items" in `journal_items` (about 50 columns plus `payload_json`, `wire_json`, `detail_json`) with epochs, revisions and an owner fence (`orca/src/main/native-chat/agent-session-journal/database/journal-domain-schema-001.ts:93`). It truncates finished tool output to 64 KB when saving (`JOURNAL_TOOL_OUTPUT_CAP_BYTES`, `journal-tool-output-cap.ts`). The journal subsystem has about 400 files. Users reported journals of 846 MB and stores of 16 GB (`docs/research/orca.md`, issue #35694).

**Measured against the spec.** The spec says to keep "each completed message unchanged, as it came from Claude Code", store completed content and not streamed fragments, derive what is shown, and add turns from the transcript later. Neither reference does this. Both store a transformed form and both cut content to save space (Inferred).

**Recommendation: rows per message, with the raw message as the source of truth.**
- `harness_messages`: `session_id`, `sequence` (per Session, monotonic; also the Client catch-up cursor), `harness` (`claude-code`), `harness_session_id`, `message_uuid` (unique per Session, so a transcript import is idempotent), `source` (`stream` | `transcript`), `received_at`, and `raw_json` (`JSON.stringify` of the SDK message as received). Nothing is updated in place.
- Bench facts live in their own tables: `projects`, `sessions` (Bench id, title, Harness reference, trust decision), and a small `session_events` table for what the Bench itself did or decided (permission request opened and answered, stop requested, model switched, Host restarted while a request was pending).
- The render model is a pure function from these rows to view items, computed in the Host when a Client attaches. A cached projection table is added only when it becomes measurably slow. Streamed deltas (`stream_event`) are relayed live and never stored. A Client that attaches mid-turn gets the stored rows plus the Host's in-memory partial text.
- Pending permission requests live in Host memory: the SDK's `canUseTool` promise is there. Each one is also recorded in `session_events`, so a Client that reattaches gets it in its snapshot, and after a Host restart the request shows as abandoned. Orca's prompt registry is likewise memory-only ("none of this state is reconstructed from the transcript", `docs/research/orca.md`).

**Strongest alternative: an event log with projections (T3).** It loses here because a generic command/event layer is a second model next to Claude Code's own messages, and the spec's rule already makes the raw messages the log. T3's own docs show the cost: events get compacted, projections become the only truth, and history was lost in the V1→V2 rewrite (Inferred from `docs/research/t3-code.md` §4).

**Needs Daniel's decision.** "Unchanged" includes images (base64 in tool results and prompts) and very long tool output. Both references cut exactly this content. There are two options:
- **(a)** Store everything byte-for-byte inside the row.
- **(b)** Move large base64 payloads into a content-addressed `blobs` table, keyed by hash, and keep a reference in the row. The original JSON can still be rebuilt exactly, and duplicates are stored once.

I recommend (b) from the first schema and a size view early, but it is a reading of "unchanged" that only Daniel can confirm.
**Reversibility:** hard, so it needs an ADR.

## 3. Transport between Host and Client

**What T3 Code and Orca do**
- **Observed:** T3's server child listens on `127.0.0.1:3773`, and the app's network-service helper (pid 97384, which carries the renderer's traffic) holds two established connections to it (`lsof -iTCP:3773`). The desktop window is a WebSocket Client of the same server the phone uses.
- **Read:** T3 uses Effect RPC over WebSocket with JSON serialization (`apps/server/src/ws.ts:4760` `RpcServer.makeProtocolWithHttpEffectWebsocket`, `:4795` `RpcSerialization.layerJson`). It authenticates at the upgrade (`serverAuth.authenticateWebSocketUpgrade`, `ws.ts:4736`), sends heartbeats, uses an ack window and splits large frames (`socketHeartbeat.ts`, `splitLargeSocketFrames`). The one-time bootstrap secret reaches the server on file descriptor 3 (`apps/desktop/src/backend/DesktopBackendConfiguration.ts:544-590`).
- **Observed/Read:** Orca's main process listens on `127.0.0.1:6768` (its runtime RPC port, `DEFAULT_WS_PORT = 6768` in `src/main/runtime/rpc/server/runtime-rpc-pairing-types.ts`), another loopback port and a Unix socket. Its own renderer instead uses Electron IPC (322 `ipcMain.handle` calls in `src/main`) and MessagePorts to a backend `utilityProcess` (`src/main/backend-desktop/backend-supervisor-child.ts`). WebSocket serves the phone and CLI, behind a transport-neutral RPC layer (`src/main/runtime/rpc/transport.ts`). T3's AGENTS.md calls this kind of split the "most common defect": a change that works on one path but is missing on others (`docs/research/t3-code.md`, trap 8).

**Options.** WebSocket is one bidirectional channel and works the same from Electron, a browser, a phone and Vitest. Electron IPC and MessagePort exist only on the desktop, so the phone would need a second path. HTTP plus SSE has built-in reconnect, but it splits commands (POST) from events (SSE). It is a reasonable second choice, not needed here.

**Observed (`host-scratch/contract-check/host.ts`, `client.ts`):** a Host WebSocket server bound to `127.0.0.1:0` that checks `?token=` and the `Origin` header in `verifyClient`:
- accepted a Client with the right token, which added a Project and then, attaching with `afterSequence: 0`, received `snapshot, projectAdded, permissionRequested`;
- refused a wrong token;
- refused the right token sent with `Origin: https://evil.example`.

The same `host.ts` ran unchanged under plain Node 26.11.1 and under Electron 45's Node 24.23.0 (`ELECTRON_RUN_AS_NODE=1`, with TypeScript types stripped by Node). The test Client used Node's built-in `WebSocket` and needed no library.

**Recommendation:** use a WebSocket server in the Host on loopback, on a random port. Each launch gets a fresh secret token that Electron's main process passes to the window (how the Client receives it is the Client research's call). Check the Origin header, because any web page in the user's browser can open `ws://127.0.0.1` (Inferred; the Origin refusal was Observed). Add a heartbeat and a maximum frame size from the start, as both references do. Use `ws` 8.23.1 (27 Nov 2026, MIT, 8 open issues) on the server.
**Strongest alternative: Orca's split** of IPC or MessagePort for the desktop and WebSocket for remote Clients. It is faster to wire in Electron, but it loses because the spec requires the desktop to use the interface the phone will use, and tests would then exercise a path the phone never takes.
**Reversibility:** moderate. The phone milestone builds on it, so record it in an ADR together with area 4.

## 4. Contract definition and run-time checks

**What T3 Code and Orca do.** T3 uses Effect Schema and Effect RPC groups in `packages/contracts` (`src/rpc.ts`), with Effect 4.2.0 throughout (`pnpm-workspace.yaml` catalog). Orca uses Zod (`~4.6.7`) and a hand-written envelope, `{id, authToken, method, params}` → `{id, ok, result|error, _meta}`, with streaming results (`src/main/runtime/rpc/core.ts`, `src/shared/backend/backend-service-contract.ts`) (Read).

**Candidates as of 8 Dec 2026** (npm registry and GitHub API, all MIT)
| Package | Latest (date) | Notes |
|---|---|---|
| zod | 4.6.7 (12 Oct 2026) | 44.7k stars. **A peer dependency of `@anthropic-ai/claude-agent-sdk` 0.3.337 (`"zod": "^4.0.0"`)**, so it is in the Host whatever we choose (Read, npm metadata) |
| valibot | 1.6.0 (4 Dec 2026) | Smallest bundles |
| arktype | 3.0.5 (7 Dec 2026) | Published one day ago, which conflicts with our release-age rule |
| effect (Schema, RPC) | 4.2.1 (6 Dec 2026) | A whole programming model; anti-slop has 5 opt-in rules just for it |
| @orpc/contract, @orpc/server, @orpc/client | 1.17.3 (1 Dec 2026); 2.0.0-beta.55 (5 Dec 2026) | Contract-first, with WebSocket and MessagePort adapters. "v1 and v2 RPC wire formats are incompatible" ([migration guide](https://orpc.dev/docs/migrations/from-v1)); v2 is "close to stable" with no date |
| @trpc/server | 11.36.8 (8 Dec 2026) | The client is typed with `import type { AppRouter } from './server'` ([subscriptions doc](https://trpc.io/docs/server/subscriptions)) |

**Observed (`host-scratch/contract-check/`, TS 7.0.2, our strictest tsconfig, `skipLibCheck: false`):**
- A Zod 4 contract with oRPC `oc` procedures and an `eventIterator` stream; a Host implemented with `implement(contract)`; and a Client typed as `ContractRouterClient<typeof contract>` that imports **only** `contract.ts`. All of it type-checks, and it ran end to end over WebSocket.
- Valibot and ArkType versions of the same event union also type-check.
- With `skipLibCheck: false`, `@orpc/shared`'s typings failed until the optional peer `@opentelemetry/api` was installed (error TS2307). This is the kind of friction our strict settings will hit with any library.

**Recommendation:**
- Use **Zod 4** for every message on the wire. It is already required by the SDK, Orca uses it, and `z.toJSONSchema` can document the protocol for the later API/MCP access in the vision. Use `zod/mini` in the Client if bundle size matters on the phone (Inferred).
- Write a **small protocol of our own** in the contract package:
  - `request {id, method, params}` → `response {id, ok, result | error}`;
  - `attach {afterSequence}` → `snapshot`, then `event {sequence, …}`;
  - one Zod schema per method and per event;
  - a typed method map, which gives full end-to-end types.

  It is a few hundred lines that Daniel can read in full. It maps one-to-one onto the spec's "bring a Client up to date", and it is roughly the shape Orca uses.
- **This is Daniel's call.** The strongest alternative is **oRPC contract-first**. It fits our boundary rule (the Client is typed from the contract alone, Observed), and it brings cancellation, typed errors and stream handling. The case against it today is that v2 will change the wire format soon, and it puts a framework between Daniel and the protocol. Either way, the schemas stay the same Zod schemas, so moving to oRPC later is a contained change (Inferred).
- tRPC loses because its Client types come from the Host's router type, which puts a Host import in the Client and breaks the dependency-cruiser rule. Effect loses because it would make the whole Host and Client Effect programs, against "small enough to understand".

**Reversibility:** the schema library is moderate to change (every contract file). The protocol layer is moderate to hard once the phone exists. ADR together with area 3.

## 5. Where the Host runs

**What T3 Code and Orca do**
- **Observed (`ps`, `lsof`, 8 Dec):** T3's process tree is main (97366) → server child (97401), and that child is the app's own Electron binary running `app.asar/apps/server/dist/bin.mjs --bootstrap-fd 3`. **Read:** `DesktopBackendConfiguration.ts:567-582` uses `executablePath: process.execPath` with `ELECTRON_RUN_AS_NODE: "1"`. The `t3` CLI is the same: `~/.t3/bin/t3` is a shell script that sets `ELECTRON_RUN_AS_NODE=1` and runs the app binary with the same `bin.mjs` (Observed, `cat ~/.t3/bin/t3`). So one Host entry point serves the desktop app, the CLI and the background service. T3 keeps the `runAsNode` fuse on deliberately for this (`scripts/build-desktop-artifact.ts:2837`). Closing the last window stops the server, and unattended use needs `t3 service install`, a launchd agent (`docs/user/remote-access.md:9`, `docs/user/background-service.md:42`). `t3 service status` printed "not installed" (Observed).
- **Observed:** I launched Orca (`open -a Orca`, 14:10). Its main process (48334) owns the databases and the RPC ports. A `node.mojom.NodeService` utility process (48620) also opens the session database (Orca's "Orca backend" `utilityProcess`, `src/main/backend-desktop/backend-supervisor-child.ts`, roles `usage | runtime`). A detached daemon, "Orca Agents" (48618, PPID 1), runs a terminal host and a login shell. After `osascript -e 'tell application "Orca" to quit'`, the daemon and its children **kept running**. When Orca was launched again later (by someone else, pid 55752), it reused the same daemon. **Read:** that daemon is a "Plain Node helper" (`src/main/daemon/executable-host/macos/macos-daemon-bundle.ts:11`), a separately bundled Node binary (the string `nodejs.org/download/release/v24.22.3` is in it), copied to Application Support "outside paths replaced by the updater".

**Experiments (`host-scratch/`)**
- **Observed:** a `utilityProcess` forked by Electron 45.6.1 has Node 24.23.0, `node:sqlite`, `ws` and `process.parentPort`. It ran the user's `claude --version` and got `2.1.339 (Claude Code)` (`spawn-main.cjs`).
- **Observed (`lifetime-main.cjs`):** the utility process ended when the app quit normally, and also when the main process was killed with `kill -9`. A utility process cannot outlive the app.
- **Read:** Electron's fuses page: with `runAsNode` disabled, "`child_process.fork` throws". It recommends "Utility Processes … where you need a standalone Node.js process (e.g. a SQLite server process)", and says apps that don't use `ELECTRON_RUN_AS_NODE` "would want to disable the feature" ([fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)). Checklist item 19 names `runAsNode` as a fuse to review ([security](https://www.electronjs.org/docs/latest/tutorial/security)). `CODING_STANDARDS.md` applies the checklist.

**Options compared**
- **In the main process:** the simplest option. But synchronous SQLite and SDK work compete with window handling (Orca tracks main-thread stalls), and a Host crash takes the window down.
- **A `utilityProcess` (recommended for Milestone 1):**
  - Electron's recommended way, compatible with turning `runAsNode` off.
  - The process is separate, so the window survives a Host crash and the reverse.
  - On macOS, closing the window does not quit the app, so Sessions keep running until Quit. That already matches the spec ("quitting stops running Sessions").
- **`ELECTRON_RUN_AS_NODE` child (T3):** the same binary can later run under launchd. It loses because it requires leaving the `runAsNode` fuse on, against the checklist.
- **A process of its own on a standalone Node (Orca's daemon):** this is the shape needed when "Sessions keep running after the Bench quits" arrives. It costs a bundled Node binary of about 98 MB, or a Node single-executable build, and launchd plumbing. It belongs to that later milestone.

**Recommendation:** the Host is a package with a plain Node entry point (`main.ts`: open the store, start the WebSocket server, report port and token to its parent). It must not import `electron`; dependency-cruiser can enforce that. Electron's main process forks it as a `utilityProcess` and passes port and token to the window. Tests start the same entry point under plain Node. When the later milestone needs a Host that outlives the app, only the launcher changes.
**Reversibility:** easy, as long as the Host never imports Electron. No ADR now; write one when the background Host arrives.
**Note (Inferred):** an app started from Finder gets launchd's minimal `PATH`, so `claude` may not be found. T3 does a shell-environment discovery for this (`T3CODE_DESKTOP_SHELL_DISCOVERY_PENDING`). Milestone 1 runs from a terminal, so this matters at the installer milestone.
**Changed on 13 December 2026:** Daniel starts the Bench from the Dock in Milestone 1, so Milestone 1 solves this (issue 1, story 81 and the decision "Started from the Dock"). Observed that day on his Mac: an app started through the Finder got `PATH=/usr/bin:/bin:/usr/sbin:/sbin` and did not find `claude`; `/bin/zsh -ilc env` from inside it returned the terminal's `PATH` in 39 to 51 ms (10 runs, Low Power Mode off).

## 6. Repository layout and package manager

**What T3 Code and Orca do.**
- T3: a pnpm workspace (`apps/*`, `packages/*`) with `packages/contracts`, `packages/client-runtime` and `packages/shared`, a catalog of pinned versions, `allowBuilds`, and `"packageManager": "pnpm@12.26.0"` (root `package.json`, `pnpm-workspace.yaml`).
- Orca: one root package (`src/main`, `src/renderer`, `src/shared`, `src/preload`) plus a few `src/packages/*`, with `minimumReleaseAge: 4320`, `shamefullyHoist: true` and `"packageManager": "pnpm@12.18.0"` (`package.json`, `pnpm-workspace.yaml`).

(All Read.)

**Candidates.**
- **Read:** pnpm 12.0.0 was published 26 Aug 2026 (a Rust rewrite, [pnpm 12 blog](https://pnpm.io/blog/releases/12.0)). `latest` is 12.26.0 (2 Dec 2026), and the 11 line is at 11.29.0 (npm dist-tags).
- **Read:** the supply-chain page documents `minimumReleaseAge` (default 1440), `allowBuilds` with `strictDepBuilds`, `trustPolicy: no-downgrade` and `blockExoticSubdeps` ([pnpm supply chain](https://pnpm.io/supply-chain-security)).
- **Contradiction:** `docs/research/code-quality-tooling.md` names pnpm 11, and the pnpm 12 blog still says `latest` points at 11. The registry shows `latest` = 12.26.0.
- **Observed:** this Mac has pnpm 10.33.1 and no `corepack` (`which corepack` finds nothing on Node 26.11.1). The pinned pnpm version therefore has to be installed deliberately (for example with `pnpm self-update`); it will not be picked up automatically.
- **Observed (`host-scratch/ws-check`):** `tsc -b` with project references works in TypeScript 7.0.2: it built `contract` (declarations), then `host`.

**Recommendation:** a pnpm 12 workspace.
- `packages/contract`: Zod schemas and protocol types; no runtime dependencies beyond zod.
- `packages/host`: `module: nodenext`, with the Harness module as the only importer of the SDK.
- The Client package(s): `module: preserve` with bundler resolution, per `code-quality-tooling.md`. Whether the Electron shell is its own package is for the Client research.

Each package declares its own dependencies, so the Client cannot even resolve the SDK and the Host cannot resolve React. Knip and dependency-cruiser run per workspace, and the different `module` settings of the two sides each get their own tsconfig.
**Strongest alternative: one package with folders (Orca).** It is simpler at first, but the boundary would rest on dependency-cruiser alone, and one `package.json` would mix Host and Client dependencies.
**Reversibility:** moderate (moving files and configs). Record it in the repo docs; an ADR is optional.

## 7. Node version

**Facts as of 8 Dec 2026**
- **Read:** Node 26 "Lithium" has been Active LTS since 28 Oct 2026, latest 26.14.0 (30 Nov 2026). Node 24 "Krypton" has been in maintenance since 20 Oct 2026, latest 24.23.0, end of life 30 Apr 2028 ([dist index](https://nodejs.org/dist/index.json), [schedule](https://github.com/nodejs/Release/blob/main/schedule.json)).
- **Read ([releases.electronjs.org](https://releases.electronjs.org/schedule.json)):** Electron 45.6.1 (3 Dec 2026, latest stable) ships Node **24.23.0**. Electron 46 (beta.1 on 7 Dec) ships Node **26.14.0** and is scheduled stable on **5 Jan 2027**. Electron supports the latest three majors. **Observed:** Electron 45.6.1 reports `node 24.23.0, modules 150`, and this Mac's Node is 26.11.1.
- **Read:** engine ranges allow both: Vitest 5 `^22.12 || ^24 || >=26`, dependency-cruiser 18 `^22 || ^24 || >=26`, better-sqlite3 `>=22`, Agent SDK `>=18.14` (npm metadata).
- **Observed:** T3's installed server runs on Electron 44.10.1, whose Node is 24.22.1 (Read, releases.json); its repo pins Node 26.14.0 for development (`package.json` `engines`). Orca's `engines` is `node: 24`, and its daemon ships Node 24.22.3.

**Recommendation:** the Host runs on whatever Node the pinned Electron carries. Pin development and CI Node to the same major: 24.23.x with Electron 45 now, then 26.14.x and Electron 46 together once 46 is stable in January. Tests then exercise the same Node and `node:sqlite` that ship. Note that SQLite already differs by runtime (Node 26.11.1 has 3.53.4, Electron 45 has 3.54.1, Observed).
**Strongest alternative: Node 26 for development now.** It is the current LTS, and T3 does this. It loses because the Host would be tested on a different major than it runs on for the first weeks of Milestone 1.
**Reversibility:** easy. No ADR.

---

## What I could not establish
- **The Orca window was not driven.** I started Orca only to observe processes, ports, sockets and database files, so I did not see when `agent-session-journal.db` is first written or what a stored chat row looks like on disk. The row shapes above are Read from source.
- **T3 was not quit or relaunched.** It was already running when I started, and not by me, so the claim that closing T3's window stops its server is Read from its docs, not Observed.
- **No run used the Claude subscription.** So I did not check whether a streamed SDK message and the same message read back from Claude Code's transcript (`getSessionMessages`) carry the same `uuid` and JSON shape. The dedupe key in area 2 depends on that, so the first storage ticket should establish it with a recording.
- **oRPC v2's stable date and final API**, and whether anti-slop's `no-object-parameters` and `no-unknown-parameters` rules clash with oRPC's or ws's callback styles: not checked, because the anti-slop rules were not installed in the scratch tests.
- **Performance of `node:sqlite` under many parallel Sessions and long conversations**, and of synchronous writes on the Host thread versus a worker thread (T3 and Orca both moved writers or readers off-thread): not measured beyond the 20k-insert probe.
- **pnpm 12's handling of `packageManager` pinning without corepack** was not run.

## Everything I left on the machine
- **Files in my scratch folder:** `~/Projekte/dm_bench-check/stack/host-scratch/`, about 353 MB.
  - `node_modules` with electron 45.6.1, better-sqlite3 13.2.0 and ws 8.23.1.
  - `contract-check/` with typescript 7.0.2, zod, valibot, arktype, @orpc/*, ws, @types/node 24, @types/ws and @opentelemetry/api.
  - `ws-check/`.
  - The probe scripts (`sqlite-probe.mjs`, `electron-main.cjs`, `child-probe.cjs`, `lifetime-main.cjs`, `idle-child.cjs`, `spawn-main.cjs`, `spawn-child.cjs`) and their logs and pid files.
- **Electron download cache:** `~/Library/Caches/electron/f99b0d51…/` (created 14:13 by `npm install electron`). npm's cache in `~/.npm` also holds the packages above.
- **Orca data, created by my first launch at 14:10 (the folder did not exist before):** `~/Library/Application Support/orca/`.
  - `profile-state.db` (plus a backup copy), `orchestration.db` and `agent-session-domain.db`, with WAL files.
  - Crashpad and Partitions folders.
  - `daemon/` sockets and token files.
  - `daemon-host/macos/terminal-host-…/Orca Agents.app`, a 98 MB copy of Orca's Node helper.
  - On first launch Orca also fetched `stablyai/orca-plugins` and `stablyai/orca-community-plugins` over git.
  - I created no Orca Project or Session. Another Orca instance (pid 55752, started at about 14:19, not by me) now uses this folder.
- **Running processes:** Orca's daemon "Orca Agents" (pid 48618), its `orca-terminal-host` (48970) and a `login … zsh -l` shell (48971). They were started by my Orca launch and survived my quit. I did **not** stop them, because the Orca instance pid 55752, which I did not start, has reattached to them. They end when that Orca user's work is done, or with `kill 48618`.
- **Processes I started and confirmed ended:** all my Electron test processes (`pgrep -fl host-scratch` is empty) and my test Host servers.
- **T3 Code:** I did not start, quit or change it. I read its database schema read-only (`sqlite3 "file:…statev2.sqlite?mode=ro"`; structure and row counts only) and ran `t3 --version`, `t3 --help`, `t3 service --help` and `t3 service status`. The running T3 instance kept writing its own logs and caches in `~/.t3/` during my run; I cannot separate any write caused by those CLI calls from that.
- **Not touched:** the DM Bench repo and `~/Projekte/dm_bench-reference/` (no `git pull`; both clones were already from 8 Dec 2026).
