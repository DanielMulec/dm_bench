# Prior art for ticket 3 (issue 26): how T3 Code and Orca own their sessions, protect their local connection, and shut down

Investigated 14 December 2026 on Daniel's Mac, in about 60 minutes. Installed apps: T3 Code (Beta) 0.1.15 (`t3 v0.1.15`) and Orca 1.4.299. Source: the clones in `~/Projekte/dm_bench-reference/` at the pinned commits, t3code `909192d8` and orca `cf150aa2`. Paths below are relative to each clone. The Claude Agent SDK I read is 0.3.337, from `~/Projekte/dm_bench-check/sdk/node_modules/@anthropic-ai/claude-agent-sdk`. Scripts and raw logs are in `/tmp/t26/investigator/`.

Labels: **Observed** means I ran it and saw it, and the log is named. **Read** means it is in the code, with file and line. **Inferred** means it is my own conclusion.

Some words used throughout:
- **Upgrade**: the HTTP request that turns into a WebSocket. A server can refuse it with an ordinary HTTP status.
- **Close code**: the number a WebSocket sends when it closes. 1001 means "going away", 1006 means "closed without a close message" (the socket was cut), 1009 means "message too big", 1013 means "try again later", and 4000–4999 are free for applications.
- **Process group**: a set of processes that one signal can reach together.
- **SIGTERM / SIGKILL**: a polite request to end, and an order the process cannot refuse.

## 1. What is new compared with the repository's research

1. **What a refused connection gets is now Observed for both apps, case by case** (table in B). T3 refuses at the upgrade with HTTP 401 and a JSON body. Orca accepts every upgrade and then cuts the socket: after 10 s of silence (1006), or with 4001 and a reason for a bad handshake.
2. **Neither app refuses a foreign Origin for a token-holding client.** T3 checks the Origin only when the credential is its browser cookie. I observed 401 for cookie plus `https://evil.example`, and 101 for a ticket plus `https://evil.example`. Orca never refuses by Origin; when an Origin is present it only narrows the caller's rights.
3. **T3's server does not drop a silent client.** A peer that never answered stayed connected for 137 s, until I stopped the server. The server sends an application "Pong" text every 20 s. Only T3's client detects a dead link (15 s). Orca's server sends ws pings every 15 s and cuts a socket after 3 missed probes.
4. **The size limits are Observed.** T3 has no limit of its own: 99 MiB is parsed (and answered with a `Defect` frame), 101 MiB gets close 1009. That the edge is the `ws` default of 100 MiB is inferred from those two sizes (B5). Orca's limit is 1 MiB (`REMOTE_RUNTIME_MAX_INBOUND_FRAME_BYTES`): 1 MiB + 1 byte gets close 1009.
5. **The answer to the ticket's "Find out first" question, from T3:** T3 always calls `close()` by itself after the interrupt (C2), and goes no further on its own: when the stop is still not confirmed in time (10 s), it does **not** kill. The turn stays "Stopping", a banner says **"Agent not responding to Stop. It may be short on memory. Force stop kills its processes."**, and a **Force stop** button kills only when the user asks. Orca escalates on its own (stdin end → 1 s → SIGTERM → 3 s → SIGKILL to the group). If even that is not proven, Orca keeps the session and does not report it as ended.
6. **The SDK's `close()` does escalate to signals, which ADR 0012 did not say when this report was written; it says so now.** In SDK 0.3.337, `close()` ends stdin, sends SIGTERM 2 s later if the process is still alive, and SIGKILL 5 s after that. It returns `void`, so a caller cannot learn from it when the process has ended. Both T3 and Orca therefore spawn the `claude` process themselves (`spawnClaudeCodeProcess`) and watch its `exit` event.
7. **What happened when the owning process died was Observed for T3.** I ran a T3 server with a real Haiku session that had a `sleep` running in the background, and stopped the server with SIGTERM and, in a second run, with SIGKILL. Nothing survived either time: `claude`, the MCP server and the `sleep` were gone within 0.2 to 2 s. T3's mechanism is a small shell "watcher" for each `claude` process, which notices that the server has gone through a pipe that only the server holds.
8. **T3's secret is not fresh for each launch.** The cookie and the WebSocket tickets are signed with a key that is stored on disk (`secrets/server-signing-key.bin`). My old cookie was still accepted after a restart (Observed). Only the pairing code is new at each start.
9. **What a connected client sees when the owner stops is Observed.** T3 sends close 1001 with an empty reason. Orca sends nothing; the socket is cut (1006).

## 2. Findings, A to F

### A. The process that owns the sessions

**A1. Who owns a session, and who starts and stops that process.**

| | T3 Code | Orca |
|---|---|---|
| Owner of the sessions | A separate backend server process. The Electron main process spawns it: the app binary run as Node, with `bin.mjs` (Read: `apps/desktop/src/backend/DesktopBackendManager.ts:518-530`). `t3 serve` runs the same server on its own (Observed: pid 6919, `…/app.asar/apps/server/dist/bin.mjs serve`). | The Electron main process itself owns structured Claude sessions. A separate long-lived terminal daemon (`Orca Agents.app … daemon-entry.js`) owns the PTYs, and where it can, chat agents too, so that they outlive an app restart (Read, `docs/research/orca.md` §2.3). Observed: the daemon (pids 48618 and 48970, started on Tuesday) kept running after I quit Orca. |
| Who stops it | Desktop main stops the server with SIGTERM, then SIGKILL after 5 s (`DEFAULT_BACKEND_TERMINATE_GRACE`, `forceKillAfter`, lines 51 and 524-525). The quit budget is 7 s (`BACKEND_QUIT_STOP_TIMEOUT`, line 54). After the time limit it logs "backend shutdown exceeded timeout; waiting for exit" and keeps waiting (lines 357-374). | Electron's quit handlers (`src/main/core-desktop/desktop-core-shutdown.ts`). |
| How it learns that its parent has gone | The server itself has no check of its parent (Read: no ppid or stdin-EOF check in `apps/server/src`). Instead the **next** desktop launch reaps a backend that survived. It keeps a record of the launcher and the backend, using macOS audit tokens, and stops a survivor with SIGTERM, then SIGKILL after 5 s and another 1 s (`DesktopBackendRecovery.ts:30-32`). For **Claude processes**, each `claude` runs under a `/bin/sh` wrapper. Its background watcher `read`s a pipe that only the server holds; when the server dies it gets end-of-file and runs `kill -TERM 0; sleep 5; kill -KILL 0` on the process group (`ClaudeAdapterV2.ts:453-460`). | The daemon has `--login-session-watch` and pid and token files (Observed in `ps`). Orca's Claude process runs under a Node "supervisor" wrapper that owns the signal ladder (`src/main/provider-process/provider-process-supervisor.ts:7-24`). I did not read how it notices a dead parent. |

**Observed: what happens to the Harness process when T3's server goes** (`/tmp/t26/investigator/t3serve2.log`, `t3serve3.log`; the `ps` output is in this session's transcript):
- *SIGTERM to the server* (as a desktop quit does), with one Haiku session whose `sleep 600` ran as a background task:
  - The server was gone within 0.2 s.
  - `sleep 600`, its `zsh` and the MCP server were gone by +0.2 s.
  - `claude` (pid 10747) was passed to launchd as its parent (ppid 1) and had ended by +0.5 s.
  - The watcher shell ended between +2 s and +3 s.
- *SIGKILL to the server* (a crash), with two Claude sessions, one of them resumed by T3 on its own after the restart (see Traps), and `sleep 700` in the background:
  - The MCP servers and `sleep 700` were gone by +0.3 s.
  - Both `claude` processes were gone by +2 s, the watchers by +3 to 5 s.
  - Nothing survived (`ps … | grep "sleep 700"` → 0).

Note that the `sleep` ran in its **own** process group (pgid 10931 ≠ claude's 10747), so the watcher's `kill 0` could not have reached it. **Inferred:** Claude Code ends its own background tasks when it gets SIGTERM or when its stdin closes. T3 additionally polls the descendants of each `claude` every second (`CLAUDE_DESCENDANT_POLL`, `ClaudeAdapterV2.ts:443`) and kills recorded ones (`killClaudeDescendant`, 565-571).

**A2. The session's states, and where the transitions are written.**
- **T3: spread over handlers, in Effect code, with no single table.** The "states" are records and items:
  - `turn.terminal` with the status completed, interrupted, cancelled or failed, and the thread marked `reusable` or `broken` (`docs/research/t3-code.md` §4.2);
  - `run_interrupt_request` with an optional `unresponsiveAt` ("Set when the provider did not confirm the stop in time; clients then offer Force stop", `packages/contracts/src/orchestrationV2.ts:2245-2250`);
  - the command `thread.interrupt.unresponsive` (4450-4457);
  - the session release reasons `manual_shutdown` and `server_shutdown` (`ProviderSessionManager.ts:165-166`).
  - The adapter keeps its own `processExited` flag and `exited` promise (`ClaudeAdapterV2.ts:2086-2105, 2484`).
  - So T3 has a "stop not confirmed" state (unresponsive). "Closing" and "ended" exist only as adapter variables (`liveQuery.stopping`, `Deferred closed`), not as states the client sees.
- **Orca: also spread over handlers**, but with a typed close result: `{root: 'exited'|'live'|'unverifiable', tree: …, selfExit?, killDelivered?}` (`src/main/provider-process/provider-process-close.ts:44-50`; the verdict type is `src/main/pty/process-retirement/pty-descendant-exit-verification.ts:104`).
  - "Ended" is an event `{type:'ended', cause:'requested-close', deathEvidenceKind?: 'kill-delivered', outcomeLost?}` (`claude-structured-session-close.ts:163-175`).
  - It is sent **only** after the exit is proven. An unproven close returns `false`, and the session stays in the map (128-137).
  - The durable record has a lease with "death evidence" (`docs/research/orca.md` §4.2).

**A3. One session, one process; a second prompt; a prompt during a stop.**
- **T3** (Read):
  - Each provider session has one live query. `interruptTurn` refuses a turn that is not the active one ("is not the active turn", `ClaudeAdapterV2.ts:16303-16308`).
  - A second message to a busy thread is queued as its next turn: `t3 thread send` says "A busy thread gets it as its next turn; nothing is interrupted" (Observed in `t3 thread --help`).
  - Force stop runs under the thread lock, so that "no new run can be created between the check and the kill" (`ThreadManagementService.ts:1631-1633`).
- **Orca** (Read, from `docs/research/orca.md`): follow-ups are queued in the window or "steered" into the running turn. A lease with a `runtimeFence` gives one process the right to write a session. I did not read how a prompt that arrives during a stop is handled.

**A4. Background work and the failure of a Harness that is being created.**
- **T3:**
  - Effect's structured concurrency: work is forked into scopes (`Effect.forkScoped`, `forkIn(parentScope)`), and closing the scope interrupts it. That is the "one place".
  - If the creation of a Claude query fails after spawn, the error handler shuts down the prompt queue, sends SIGKILL to the child it spawned, **waits for its exit** (bounded at 10 s) and then disposes the SDK query. The comment: "SDK disposal can return before process exit; await the owned child's exit before retrying" (`ClaudeAdapterV2.ts:2174-2196`).
  - A boot timeout covers `initializationResult()`: "The SDK leaves query() boot unbounded" (2124-2134).
- **Orca:** plain TypeScript with explicit promise tracking, such as `trackBackgroundWrite` in the close input (`claude-structured-session-close.ts:116`) and "Final stats flush…" in the shutdown. I found no single supervisor. Not read in depth.

### B. The protection of the local connection

**Observed: what each attempt got.** The scripts are `t3-probes.mjs`, `t3-probes2.mjs`, `silent.mjs`, `orca-probes.mjs` and `orca-probes2.mjs`; the logs have the same names with `.log`. T3 was probed as `t3 serve --base-dir /tmp/t26/investigator/t3home --port 38771 --host 127.0.0.1`, the same server the desktop app runs. Orca was probed on its running WebSocket `127.0.0.1:6768`.

| Attempt | T3 Code (`/ws?orchestrationProtocol=2`) | Orca (`ws://127.0.0.1:6768/`) |
|---|---|---|
| No secret, no Origin | **HTTP 401** at the upgrade, body `{"_tag":"EnvironmentAuthInvalidError","code":"auth_invalid","reason":"missing_credential","traceId":…}`, after 4 ms | **101 accepted**; no frames; cut after **10.0 s** with **1006** (the time limit before authentication) |
| No secret, Origin `https://evil.example` | HTTP 401 `missing_credential` | 101, cut after 10.0 s with 1006 |
| Wrong secret | HTTP 401 `reason:"invalid_credential"` (ticket `AAAA…`) | Invalid hello → **close 4001 "Invalid public key"**; non-JSON → **4001 "Invalid handshake message"**, after 1-5 ms. A wrong device token after a valid handshake gets 4001 "Unauthorized" (Read: `e2ee-channel.ts:185, 258`; `mobile-socket-wiring.ts:307`). |
| Valid ticket, Origin `https://evil.example` | **101 accepted** and stays open | n/a (no Origin rule) |
| Valid ticket, no Origin | 101 accepted | n/a |
| Valid browser **cookie**, Origin `https://evil.example` | **HTTP 401 `invalid_credential`** (the Origin check for cookies) | n/a |
| Valid cookie, no Origin, or same Origin | 101 accepted | n/a |
| The same ticket used twice | Both accepted (not single-use without DPoP, a proof-of-possession scheme) | n/a |
| Wrong protocol version (`orchestrationProtocol=1`) | **HTTP 426**, `{"code":"orchestration_protocol_incompatible",…}` | n/a at the upgrade |
| Non-JSON frame after connecting | A `{"_tag":"Defect",…SyntaxError…}` frame; the socket stays open | 4001 "Invalid handshake message" (before authentication) |
| 99 MiB frame | Received and parsed: a `Defect` frame, the socket stays open | — |
| Just above the limit | 101 MiB → **close 1009**, empty reason, after 0.5 s | 1 MiB + 1 byte → **close 1009**, empty reason, after 5 ms |
| Silent peer (handshake by hand, then no byte, no pong) | **Never dropped**: a `{"_tag":"Pong"}` text frame every 20.0 s; still open at 137 s; then 1001 when I stopped the server | 1006 after 10 s (before authentication). After authentication: 3 missed 15 s probes (Read) |
| Owner process stops | **close 1001**, empty reason, 1.4-2.0 s after the client opened; the server exited within 0.5 s of SIGTERM | **1006** (cut, no close frame), about 1 s after `quit app "Orca"` |

**B1. Address and port.**
- **T3:** loopback by default. `--host` and `--port` are flags (`t3 --help`). The desktop backend is loopback unless the user exposes it (`DesktopServerExposure.ts`). The window learns the address and the bootstrap secret through a synchronous IPC call, `getLocalEnvironmentBootstraps` (`apps/desktop/src/ipc/methods/window.ts:203-246`).
- **Orca:** `127.0.0.1:6768` was listening (Observed). `ws-transport.ts:179-222` tries the configured port and falls back to port 0. A source-address guard and a cap on TCP connections act before the upgrade (243-252). Orca also had a second listener on a random port (54278, which answered 404 to `/`). The window does not use the socket: it calls the same dispatcher over Electron IPC (`docs/research/contract-messages-prior-art.md`).

**B2. The secret.**
- **T3** has three layers:
  - The desktop bootstrap secret travels over an inherited file descriptor (fd 3, `--bootstrap-fd`; `DesktopBackendManager.ts:495-527`). It is turned into a token as HMAC-SHA256 over 12-hour windows and compared with `Mac.timingSafeEqual` (`packages/shared/src/desktopBootstrapToken.ts:5-36`).
  - It is exchanged for a session (a cookie or a bearer token).
  - A short **WebSocket ticket** (5 min, `SessionStore.ts:493`) travels **in the URL query** as `wsTicket`. It is an HMAC-signed claims blob (`SessionStore.ts:1046-1080`), signed with a 32-byte random key that is **stored on disk** (`PayloadSigner.ts:49`; the file `userdata/secrets/server-signing-key.bin` was Observed).
  - It is compared in constant time (`auth/utils.ts:88-96`).
  - Without it: HTTP 401 (Observed).
- **Orca:** per-device tokens that pairing creates. The token travels **inside an end-to-end-encrypted first message** (an `e2ee_hello` key exchange, then an encrypted auth message), not in the URL or a header (Read: `src/main/runtime/rpc/mobile/e2ee/e2ee-channel.ts:190-262`). A connection without it is accepted and then cut: by the 10 s time limit (1006), or by 4001 and a reason.

**B3. The Origin check.**
- **T3:** only for cookie credentials: "Cookies span ports; reject cookie-authenticated requests and sockets from other same-site origins" (`EnvironmentAuth.ts:912-935`).
  - Allowed: no Origin at all ("Missing Origin allows same-origin reads and non-browser clients", 833-841), `Sec-Fetch-Site: same-origin`, the server's own host, `t3code://app`, and the dev URL.
  - A refused Origin gets HTTP 401 `invalid_credential`.
  - A ticket or bearer token is accepted from any Origin (Observed).
- **Orca:** no refusal. `hasUpgradeOrigin` marks the caller as a browser, which narrows its scope (`ws-transport.ts:273`, `device-principal.ts:46-52`).

**B4. The heartbeat.**
- **T3:**
  - The server writes `{"_tag":"Pong"}` after 20 s without output (`apps/server/src/socketHeartbeat.ts:6-11`), meant to keep reverse proxies open.
  - The client pings every 5 s when idle, and gives up after 15 s without any frame (`packages/client-runtime/src/rpc/session.ts:67`, `protocol.ts:11-13`), with the message "… stopped responding for 15s".
  - The server has no time limit of its own for a silent client (Observed: 137 s).
- **Orca:**
  - The server sends ws pings every 15 s. Any inbound frame counts as life. After **3** consecutive misses the socket is cut (`terminate`, so the client sees 1006) (`remote-runtime-server-heartbeat.ts:4-5, 63-104`).
  - A tick that is late by more than 1.5 intervals (the Mac slept, or the event loop stalled) charges no miss (69).
  - The reap is recorded as a trace span, because "the console line reaches nothing in a packaged host" (107).
  - Before authentication the heartbeat does not run; the 10 s pre-auth timer owns the socket (`node-websocket-lifecycle.ts:77-84, 96-99`).

**B5. The largest message.**
- **T3:** no limit of its own. It runs on `ws`'s default of 100 MiB. I found no `maxPayload` in `apps/server/src`; the default is my inference from the observed edge between 99 and 101 MiB. Above it: 1009. A 99 MiB frame was read in full and JSON-parsed before the refusal, so the memory was spent. For output, T3 splits large server frames into parts (`splitLargeSocketFrames`, `ws.ts:4889-4901`).
- **Orca:** 1 MiB inbound (`remote-runtime-memory-limits.ts:10`, `ws-transport.ts:255-258`). Above it: 1009, raised by `ws` while it reads the message (the limit holds for a whole message, also one sent in several frames), so nothing reaches the handler. Outbound has its own budget (`closeForOutboundBudget`, `e2ee-channel.ts:171`).

**B6. A version check when the connection opens.**
- **T3:** HTTP 426 at the upgrade (Observed; `ws.ts:4752-4764`). It is checked **before** authentication, so an unauthenticated client learns the version (Inferred from the order).
- **Orca:** none at the upgrade. The versions travel in `status.get` (`docs/research/contract-messages-prior-art.md` §11).

### C. Shutdown

**C1. The order, and the time limits.**
- **T3 server** (Read, `serverRuntimeStartup.ts:513-539`): fail the command gate ("Server runtime is shutting down."), interrupt the effect worker, then `providerRuntimeRecovery.prepareForShutdown`, then `providerSessions.shutdown`, then a reconciliation.
  - Sessions are released **in parallel** (`concurrency: "unbounded"`), with the reason `server_shutdown`. Subscribers are *interrupted* rather than failed. The comment: "Shutdown must fit the launcher's 5 s deadline with up to 15 sessions" (`ProviderSessionManager.ts:3443-3467`).
  - Each session's scope close is bounded at **30 s**. After that it logs `provider-session-scope-close-timeout`, keeps waiting **in the background**, and goes on (1722-1753).
  - The HTTP listener and the sockets close as the outer Effect scope ends. The clients got close 1001 (Observed).
  - Above all this sits desktop main: SIGTERM, then 5 s, then SIGKILL; 7 s in total (`DesktopBackendManager.ts:50-57`).
  - Observed with no session running: exit 0.5 s after SIGTERM. With one running turn: under 0.2 s.
- **Orca transport** (`node-websocket-lifecycle.ts:123-152`): stop the heartbeat, `terminate()` every client ("Half-open phones may never ACK close, keeping httpServer.close pending"), `wss.close()`, then `httpServer.close()` plus `closeAllConnections()`. There is no time limit there. The app quit runs named steps with their own limits (`desktop-core-shutdown.ts`; for example `SHUTDOWN_CHECKPOINT_FLUSH_DEADLINE_MS = 20_000` and 2 s for git ref maintenance). The quit took about 1 s (Observed).

**C2. How one session is stopped.**
- **T3, a turn** (`ClaudeAdapterV2.ts:16273-16360`):
  - mark the turn as interrupted;
  - `query.interrupt()` bounded at 10 s;
  - **always** `query.close()`;
  - wait for the `closed` deferred for up to `CLAUDE_STOP_CONFIRM_TIMEOUT_MS = 10_000`.
  - Above it, the session manager has `PROVIDER_INTERRUPT_TIMEOUT_MS = 15 s`, "past adapters' own 10 s stop fallbacks" (`ProviderSessionManager.ts:103-104`).
  - The process's end is known from the child's own `exit` event, because T3 supplies `spawnClaudeCodeProcess` (2086-2105). The query exposes `exited` (2484).
  - When `claude` exits, the wrapper kills its whole process group with SIGKILL (500).
- **Orca, a session close** (`claude-structured-session-close.ts:119-137`): settle all pending permission requests with `null`, then `connection.close()`. That runs:
  - capture the process tree;
  - end stdin;
  - SIGTERM to the supervisor;
  - wait for a graceful exit (1.5 s without a supervisor, or the supervisor's full budget plus 0.5 s);
  - reap the tree with SIGKILL;
  - wait 1 s more.

  It returns a verdict. The supervisor's own ladder is 1 s after stdin ends, then SIGTERM, then 3 s, then SIGKILL to the group, with 1.5 s for the reap and 1 s to drain the output (`provider-process-supervisor.ts:7-24`; `claude-child-exit-proof-ladder.ts:9-25`).

**C3. When the time limit passes and the process is not confirmed ended. This is the ticket's question.**
- **T3, when the user stops a turn:**
  - **No automatic escalation.** The code says "The turn stays open: the CLI may still be working, and the user decides whether to Force stop it" (`ClaudeAdapterV2.ts:16337-16350`). It returns `ProviderAdapterInterruptTimeoutError`, which becomes `ProviderTurnControlError{unresponsive:true}` (`ProviderTurnControlService.ts:315-327`) and is recorded as `unresponsiveAt`.
  - **What the user sees:** the banner "Agent not responding to Stop" with "It may be short on memory. Force stop kills its processes.", a running timer, and a **Force stop** button (`apps/web/src/components/chat/ThreadActivityBanners.tsx:200-228`).
  - **Force stop** takes the thread lock, kills the thread's agent scope with SIGKILL, and settles the run with `FORCE_STOP_REASON` (`ThreadManagementService.ts:1627-1700`).
  - **On macOS the agent scope does nothing.** Scopes are systemd on Linux and job objects on Windows; on darwin `AgentScope.defaultValue()` has `kill: () => false` (`apps/server/src/process/agentScope.ts:129-132`, `packages/shared/src/AgentScope.ts:71-80`). **Inferred:** on a Mac, Force stop settles the run in T3's records, and the process ends only by the adapter's own group kill or by the SDK's SIGTERM/SIGKILL ladder (see D). I did not observe a Force stop.
- **T3, when the provider stalls in a retry:** `failStalledTurn` interrupts, closes with a 10 s bound and "settle[s] the turn without it" ("The CLI did not confirm the stop", `ClaudeAdapterV2.ts:7967-8000`).
- **T3, at shutdown:** the session's close is waited for up to 30 s, then logged, and the server goes on (above). Desktop main kills the server at 5 s anyway. After that, the watcher's group kill (TERM, then KILL 5 s later) and the next launch's recovery cover what is left. The user sees nothing; it is a log line.
- **T3, when creation fails:** SIGKILL to the child it spawned, then wait for its exit for up to 10 s (A4).
- **Orca:**
  - **It escalates by itself** to SIGKILL of the process tree, within about 5 to 6 s.
  - If the exit is still **not proven**, `close()` returns `false` and resets its promise so that it can be tried again (`claude-stream-json-connection.ts:278-286`), and it logs "root exited but a descendant survived the close".
  - The session is **not** deleted and no `ended` event is sent (`claude-structured-session-close.ts:134-137`).
  - A kill that was sent but not seen to finish is reported as `deathEvidenceKind: 'kill-delivered'`, not as a clean exit (170-173).
  - What the user then sees I did not establish.
- **Observed (T3):** in both of my server stops, nothing was left behind (A1). I could not make a `claude` process refuse to end, so the "not confirmed" path itself was not observed in either app.

**C4. What a connected client sees when the owner stops.** T3 sends close **1001** with no reason, and the client shows its reconnect state. Orca **cuts** the socket (1006), with no last message. Both are Observed (`t3-holdopen.log`, `t3-holdopen2.log`, `orca-quit-client.log`).

### D. The Claude Agent SDK's own `close()` and `interrupt()` (Read, SDK 0.3.337)

- **Its types:** `close(): void`, documented as "Close the query and terminate the underlying process … forcefully ends the query" (`sdk.d.ts:3687-3695`). `interrupt(): Promise<SDKControlInterruptResponse | undefined>` (3267).
- **`Query.close()`** calls `this.cleanup()` and **discards its promise** (in `sdk.mjs`, `close(){this.cleanup()}`). Cleanup:
  - runs the cleanup callbacks and aborts the cancel controllers;
  - calls `transport.close()`;
  - rejects the pending control responses and closes the in-process MCP servers;
  - then awaits `transport.waitForExit()` **raced against 2,000 ms**.
- **`ProcessTransport.close()`** ends stdin and removes the abort listener. If the process is still running, a timer of `ztt = 2000` ms is armed. When it fires and the process is still alive, it sends **SIGTERM**, then **SIGKILL after 5,000 ms** if `exitCode` is still null (on Windows, SIGKILL after 5 s). The SIGKILL goes to the `claude` process only, not to its group.
  - So `close()` alone, on a `claude` that does not exit, ends in SIGTERM at about 2 s and SIGKILL at about 7 s.
  - **Inferred:** ADR 0012's "never kills it outright" holds for our own code, but the SDK's `close()` itself escalates to SIGKILL.
- **The SDK has an exit hook.** It tracks every child it spawned and sends SIGTERM to all of them when the host process exits (`killAll`, in `sdk.mjs` around the `signal-exit` code).
- **How a caller learns that the process has really exited:**
  - `close()` returns nothing.
  - `await query[Symbol.asyncDispose]()` or `await query.return()` awaits cleanup, but cleanup waits for the exit for at most 2 s and swallows a timeout. T3 notes "SDK disposal can return before process exit" (`ClaudeAdapterV2.ts:2176`).
  - `transport.waitForExit()` exists on the Transport interface, but the Query does not expose it.
  - The reliable way, which both T3 and Orca use: pass `spawnClaudeCodeProcess`, keep the `ChildProcess`, and wait for its `exit` event. Orca adds a tree verdict on top.
- I did not run a Claude session for D.

### E. Claude Code's own local connection (short, partly established)

- **Observed:** three running `claude` 2.1.346 processes (pids 1484, 18605 and 20203) each listened on a random `127.0.0.1` port (63365, 60838, 62835).
- I did not establish what they are, how their token is made or checked, or what a connection without it gets. I skipped it under the 10-minute rule.
- I did not touch those processes. They belong to Daniel's sessions.

### F. How they test this (short, Read)

- **T3:**
  - Socket tests run an in-memory RPC server or a real server on port 0 (`docs/research/contract-messages-prior-art.md` §12).
  - The backend manager, the recovery and the auth have unit tests: `DesktopBackendManager.test.ts` (1,027 lines), `DesktopBackendRecovery.test.ts`, `EnvironmentAuth.test.ts` and `DesktopLocalEnvironmentAuth.test.ts`.
  - The heartbeat is tested with `TestClock.adjust("15 seconds")` (`packages/client-runtime/src/rpc/session.test.ts:1034`).
  - `ClaudeAgentSdkQueryRunner.test.ts` and `ThreadManagementService.test.ts` provide fake `AgentScope` layers.
  - Provider behaviour is tested by replaying recorded traffic.
  - I found no generated sequences (no fast-check).
- **Orca:**
  - Test-only overrides for the heartbeat interval, the clock and the pre-auth timeout (`ws-transport.ts:47-52`).
  - A stand-in for the relay spawn (`src/main/claude/relay/claude-relay-spawn-stand-in.ts`).
  - Integration tests that tear down real process trees (`src/main/provider-process/provider-exec-tree-teardown.integration.test.ts`).
  - A performance test (`managed-provider-agent-memory.performance.test.ts`).
  - Unit tests are "the exception" by policy.
  - No generated sequences found.

## 3. What this means for our Host

**Where the token travels, and how a refusal looks.**
- *Options:*
  - (a) In the URL query, refused at the upgrade with HTTP 401 (T3). It is cheap, a Node client can send it, and the test Client already connects with a URL only. Its cost: the token can appear in logs and in a URL bar.
  - (b) In the first message (Orca). Every connection is accepted, and a refusal is a close code. Its costs: a time limit before authentication, and state for sockets that have not authenticated yet.
  - (c) In the `Sec-WebSocket-Protocol` header. A browser can set it, but it is easy to get wrong.
- *Recommendation:* (a). Refuse at the upgrade with a plain 401 and a small JSON body, and compare with `crypto.timingSafeEqual` over equal-length buffers. A refusal at the upgrade means no WebSocket ever exists, so "changes nothing in the Host" holds without effort. Unlike T3, make the token per launch and keep it in memory only (the ticket asks for this; T3's key lives on disk). 32 bytes from `crypto.randomBytes`, as T3's key, is enough.

**The Origin rule, including the missing header.**
- T3 allows a missing Origin, because Node clients and same-origin reads send none, and refuses foreign Origins only for cookie credentials. Orca refuses none.
- *Recommendation:* refuse at the upgrade every Origin that is present and not on an allow list: our window's origin, and in development the dev-server origin. Allow a missing Origin, because the test Client and later the CLI are Node programs and a browser always sends one. Answer with HTTP 403 so that it can be told apart from a bad token's 401. This is stricter than both apps; the cost is one allow list to keep current.
- Whether the token check or the Origin check comes first is a choice of the table. **Inferred:** Origin first leaks nothing about tokens.

**Heartbeat numbers.**
- Orca's design is the one to copy: the server pings, any inbound frame counts as life, and the socket is cut after N missed probes. A late tick charges no miss (the Mac sleeps). T3's server has no detection at all.
- *Recommendation:* ws-level ping every 15 s, cut after 2 to 3 misses (30 to 45 s), with Orca's stalled-tick rule. The test needs an injectable interval and clock, as Orca has.
- What a cut client means for the Host: its attachments and subscriptions are released. Its open permission requests stay, because the ticket says they survive a detach.

**The size limit.**
- *Recommendation:* set `maxPayload` explicitly, as Orca does (1 MiB). The `ws` default of 100 MiB lets a client make the Host read and parse 99 MiB, which I observed in T3. Above the limit, `ws` closes with 1009 while it is still reading the frame, before any handler runs. That satisfies "changes nothing in the Host" by construction.
- The output side is the contract's business: bounded parts, as in ticket 2.

**The order of shutdown, and its limits.**
- *Seen:* T3 releases its provider sessions before its outer scope closes the listener and the sockets (C1); for Orca only the order of its transport's teardown is known. Neither is the order recommended below.
- *Recommendation:*
  1. Close the HTTP listener, so that new upgrades are refused.
  2. Refuse new requests on the open sockets with a typed "Host is stopping" failure.
  3. Stop all Sessions in parallel, as T3 does, each with its own limit.
  4. Close the sockets with 1001 and a reason such as "host stopping". That is more helpful than Orca's cut, and T3 does it.
  5. Finally `terminate()` whatever has not closed after a short wait, as Orca does, so that a half-open client cannot hold the stop.
- *Limits seen elsewhere:* T3 has 5 s for the whole server and 7 s with the kill; Orca's ladder is about 5.5 s per process. A Session stop of 10 s and a Host stop of about 15 s would fit the probe's measurements (close ended Claude Code within 3 s). That is Inferred, not measured for our Host.

**When a stop is not confirmed in time. The choice for Daniel.**
- *(1) Mark, keep, and let the user decide (T3).* The Session goes to `stopNotConfirmed`. The Clients show "Claude Code is not responding to Stop", and the user can retry or, later, force it. Cost: one more state with its own cells, and a later "force" decision. It is honest, and it matches "an end that is not confirmed is never reported as a successful stop".
- *(2) Escalate by ourselves (Orca), with SIGTERM/SIGKILL to the process group.* ADR 0012 rules this out for our own code: a killed `claude` left its shell command running in the 6 December check.
- *(3) Go on and leave the process (T3's 30 s scope close at shutdown).* Only acceptable when the Host itself is exiting. The SDK's exit hook then sends SIGTERM to `claude` (D); the ladder of `close()`, SIGTERM and then SIGKILL, runs on timers in the Host's own process and so only while the Host lives. Claude Code itself ended its background `sleep` on SIGTERM in my T3 runs; that the children of a `claude` that ignores SIGTERM end is not guaranteed.
- *Recommendation:*
  - For a Session stop while the Host keeps running: (1).
  - For a Host stop: report each such Session as "stop not confirmed" in the stop result, and still finish within the Host's limit, rather than wait without end.
  - In both cases, learn the exit from the child's own `exit` event. That means spawning `claude` ourselves through `spawnClaudeCodeProcess`, which both apps do. `close()` gives no promise, and its disposal gives up after 2 s.
- Two facts belong in the brief for this choice:
  - The SDK's `close()` already ends in SIGKILL of `claude` (D), so "never kills it outright" is about our own code only.
  - What the user sees is a product decision, so it comes to Daniel, as the ticket says.

**One more thing for the table.** Something must notice that the Host itself has died. T3's pattern does this: a pipe that only the Host holds, and a watcher that stops the group when it reads end-of-file. Otherwise a crashed Host can leave `claude` running. That belongs to the "Process model" of a later ticket, but the table could name it.

## 4. Traps: what went wrong for them, with evidence

- **"The CLI keeps working after its pipes close."** That is why T3 wraps each `claude` in a watcher shell that kills the group when the server's pipe ends (`ClaudeAdapterV2.ts:462-466`).
- **SDK disposal returns before the process has exited.** Retrying too early started a second `claude` (`ClaudeAdapterV2.ts:2176`).
- **The SDK leaves `query()` boot unbounded.** It took "about a minute on a host with CPUs 12x oversubscribed" (2124-2126).
- **`return()` on the message generator "queues behind a pending CLI read and deadlocks interruption"** (`ClaudeAdapterV2.ts:1380`, already in ADR 0012).
- **A scope close "can wedge on a misbehaving adapter finalizer (e.g. a provider process that never yields its message stream)"**, hence the 30 s bound (`ProviderSessionManager.ts:1722-1723`).
- **Killing a supervisor too early orphans Claude:** "A signalled supervisor escalates on its own; forcing it sooner kills it and orphans Claude" (Orca `claude-child-exit-proof-ladder.ts:10`). Also "Wrapper stop budget; killing it before both graces and reap finish can orphan the group" (`provider-process-supervisor.ts:20`).
- **"Exited roots can leave reparented descendants undiscoverable".** Capture the process tree before you stop it (Orca `claude-stream-json-connection.ts:273`).
- **Half-open clients block `httpServer.close()`.** Orca terminates instead of closing gracefully (`node-websocket-lifecycle.ts:132-134`). The same goes for over-capacity sockets: close with 1013, then terminate after 1 s (154-160).
- **Lost pongs on mobile links.** One missed probe reaped live phones, hence 3 misses (Orca `remote-runtime-server-heartbeat.ts:4`, STA-3320).
- **A one-message snapshot and the client's liveness timer** (T3 #23731, #15365), already in the contract report.
- **T3 resumed a thread by itself after a restart.** When I restarted the server, it reopened the first test session's `claude` process (pid 12289) without being asked (Observed). The "threadRestartContinuation" capability and `RestartContinuation.ts:40` tell the agent: "Your last turn was cut short, so a command … may have finished or may still be running." A Host that resumes after a crash has to face this question.
- **A stored signing key makes old cookies valid across launches** (Observed). The ticket's "new at every start" rules this design out for us.
- **On macOS, T3's Force stop may be weaker than it reads.** The agent scope is a no-op on darwin (`agentScope.ts:132`). Inferred, not observed.

## 5. Not established

- **The "stop not confirmed" path itself, in either app.** I could not make `claude` refuse to end. Both of my T3 stops ended everything within 2 s. I did not try Orca with a running session, because its only session belongs to Daniel and I did not want to start agents under his Orca profile.
- **T3's Force stop on macOS:** what it really kills. I read it only, and I did not drive the T3 window.
- **Orca's WebSocket past authentication** (needs pairing a device, which would change Daniel's Orca) and the 3-miss heartbeat reap. Both are Read only.
- **Orca: what the user sees when a close is unproven**, how the main process notices that its parent has died, and how a prompt during a stop is handled. I did not read these.
- **Orca's second listener (port 54278):** its purpose. It answered 404 to `/`.
- **E:** Claude Code's own local listeners. I only saw that they exist.
- **T3's 100 MiB limit as the `ws` default:** inferred from the observed edge (99 MiB passes, 101 MiB is refused) and from a grep that found no `maxPayload`. I did not unpack the bundle to confirm it.
- **The SDK source is minified.** D is read from `sdk.mjs` 0.3.337, which is not the version Orca (0.3.330) or T3 ship. Claude Code 2.1.346 was installed.

## 6. What I did outside the scratch folder, and what I left on the machine

- **The T3 server, three times.** I ran `t3 serve` with `--base-dir /tmp/t26/investigator/t3home`, so its state, its secrets and its database are in the scratch folder. I stopped it with SIGTERM, SIGTERM and **SIGKILL**. No T3 process is left (`ps` → 0).
- **Two Claude Code sessions through T3** (Haiku 5.5, project `/tmp/t26/investigator/proj`), each asked to run `sleep 600` or `sleep 700` in the background, which cost a few cents of Daniel's Claude usage.
  - Claude Code wrote their transcripts to `~/.claude/projects/-private-tmp-t26-investigator-proj/`, outside the scratch folder. It may also have written shell snapshots under `~/.claude/shell-snapshots/`.
  - All `claude`, `sleep` and watcher processes of these sessions have ended (checked).
  - T3 started Daniel's configured MCP server (`~/.pencil/mcp/…/mcp-server-darwin-arm64`) for each session; those have ended too.
- **Orca.** It was not running when I started; only its daemons were (pids 48618 and 48970, from Tuesday). I opened it with `open -a Orca`, probed `127.0.0.1:6768` (about 10 connections, all refused or timed out, no pairing) and quit it with `osascript -e 'quit app "Orca"'`. No dialog appeared. The daemons still run, untouched. Orca's logs will show the refused handshakes.
- **npm.** I installed `ws@8.23.2` into `/tmp/t26/investigator/node_modules`.
- **Nothing else.** I answered no system dialogs, used no keychain items, changed nothing in `~/Projekte/dm_bench` or in the reference clones (no `git pull`), and did not touch Daniel's running `claude` processes. T3 may have sent anonymous usage events, although I set `T3CODE_TELEMETRY_ENABLED=false`.
