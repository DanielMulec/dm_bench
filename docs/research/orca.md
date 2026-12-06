# Research: Orca (orca.dev) — architecture of an agent-orchestration desktop app

Researched against the live site, docs and `stablyai/orca` `main`. Observed "now" in the sources is about 2026-12-06, the date of the latest release and push seen.

Evidence labels used throughout:
- **[Source]** is stated directly in code or docs.
- **[Interp]** is my reading of the source.
- **[Infer]** is my own inference.

## Summary

`https://orca.dev/` is the right product. Orca is an MIT-licensed Electron "agent development environment" from Stably AI (YC-backed). It runs many coding-agent CLIs in parallel, one git worktree each, and has a mobile companion. It has two ways of driving agents:
- **Terminal mode.** `node-pty` plus xterm.js shows the raw CLI.
- **"Structured chat" mode.** Orca shows its own transcript UI over a programmatic channel. Claude goes through the official `@anthropic-ai/claude-agent-sdk`, which spawns the user's own `claude` binary. Codex goes through a persistent `codex app-server` JSON-RPC process.

On top of both sits a durable, provider-neutral session record plus a SQLite journal. That journal is what lets desktop, phone and remote servers share one view of a conversation. The architecture is very close to DM Bench's goals. It is also large and fast-moving, and its permission handling is a known source of bugs. One legal risk for a Claude front end is flagged in finding 6.

## Product identification

**Claim:** `orca.dev` is an app for orchestrating and running coding agents. Confidence: high (about 98%).
- The site says "Run Claude Code, Codex, and any other coding agent in parallel, each in its own worktree." **Support:** direct. [orca.dev](https://orca.dev/)
- The GitHub repo `stablyai/orca` lists `homepage: https://orca.dev`, MIT licence, description "run a fleet of bots with your own subscription (e.g. Claude Code, Grok, Agy, Codex)". [GitHub API](https://api.github.com/repos/stablyai/orca)
- **Name collisions to avoid:**
  - A Go CLI `orca-cli/orca` ("Hunt in pods", Claude Code, Codex and Aider in git worktrees) surfaced in search. It is unrelated.
  - Homebrew warns that bare `brew install orca` is "an unrelated Plotly cask". [README](https://github.com/stablyai/orca/blob/main/README.md)
  - Use `stablyai/orca`.

## Findings

### 1. What it is, licence, maturity, maintenance

1. **Claim:** Open source under the MIT licence, built by Lovecast Inc. d/b/a Stably AI. Repo created 2026-03-17. **Sources:** [GitHub API](https://api.github.com/repos/stablyai/orca), [README](https://github.com/stablyai/orca/blob/main/README.md). **Support:** direct. **Confidence:** high.
2. **Claim:** Very actively maintained.
   - Releases v1.4.290, v1.4.291 and v1.4.292 landed on 2026-12-04, 12-05 and 12-06.
   - `package.json` is at 1.4.214 on `main`.
   - The README says "we ship daily".
   - GitHub reports about 11,143 open issues, 10,279 forks and `pushed_at` 2026-12-06.
   - The repo is about 4.4 GB, and the tree listing returned 46,947 entries.
   - **Sources:** [releases API](https://api.github.com/repos/stablyai/orca/releases?per_page=3), [package.json](https://raw.githubusercontent.com/stablyai/orca/main/package.json). **Support:** direct. **Confidence:** high.
3. **Claim:** GitHub reports about 159k stars.
   - **Source:** [GitHub API](https://api.github.com/repos/stablyai/orca) (`stargazers_count` 159253, `subscribers_count` 192).
   - **[Infer]** That is extreme for a 9-month-old repo, and the watcher count is tiny. I did not investigate whether it is organic.
   - Use as a rough signal of attention only. Maturity is better judged from the issue tracker (finding 8), which shows a fast-moving product with many rough edges.
   - **Confidence:** low on interpretation.
4. **Claim:** The repo is a very large monorepo with a heavy process culture.
   - It has dozens of CI workflows and many "ratchet" static checks.
   - `AGENTS.md` says tests are "the exception", proven by running the app via CDP screenshots, with golden E2E journeys as the main safety net.
   - The "First Class Citizens" list is: cross-platform, remote hosts, mobile, folder workspaces.
   - **Sources:** [AGENTS.md](https://raw.githubusercontent.com/stablyai/orca/main/AGENTS.md), [CONTRIBUTING.md](https://raw.githubusercontent.com/stablyai/orca/main/.github/CONTRIBUTING.md). **Support:** direct.
5. **Claim:** The `cloud/` directory holds proprietary-looking hosted services (push, connector-wake, cloud-SQL rollout actions).
   - Orca Bots (Slack/Linear/GitHub connectors) and Orca Relay sign-in depend on an "Orca Cloud" account.
   - **Sources:** repo tree in the [fetch of the repo](https://github.com/stablyai/orca), [remote-servers doc](https://orca.dev/docs/remote-servers) ("the server's own sign-in to Orca Cloud"). **Support:** direct.
   - **Missing:** I did not verify whether `cloud/` is under the same MIT licence. The README states MIT for "Orca" overall.

### 2. Tech stack and process layout

1. **Claim:** Desktop shell is Electron 45.6.1. UI is React 19 with Zustand, Tailwind 4, shadcn/Radix, Monaco, TipTap, xterm.js 6 (with WebGL addon) and `@tanstack/react-virtual`. Build is electron-vite/Vite 8 with TypeScript 7 and pnpm. Node 24. **Source:** [package.json](https://raw.githubusercontent.com/stablyai/orca/main/package.json). **Support:** direct. **Confidence:** high.
2. **Claim:** Runtime dependencies include `@anthropic-ai/claude-agent-sdk` 0.3.330, `node-pty`, `ws`, `ssh2`, `tweetnacl`, `zod`, `@parcel/watcher` and `@linear/sdk`. Mobile is a separate app in `mobile/` with its own lockfile (Expo/React Native per the iOS/Android store releases). **Source:** same. **Support:** direct for deps. **Confidence:** high. The mobile framework is **[Interp]** from the `mobile/` dir and "mobile-ios/android-release" workflows; I did not open `mobile/package.json`.
3. **Claim:** Process layout is several cooperating processes (see the `src/main/` tree).
   - **Electron main + renderer.** Also an `@orca/process-host` workspace package for spawning.
   - **Terminal daemon** (`src/main/daemon/`). It owns PTYs behind a Unix-socket endpoint so terminals and agents survive app restarts. Its `AGENTS.md` documents endpoint-ownership invariants after repeated races.
   - **`orcad`**, a headless Node server that the same runtime can run in. `orca serve` starts it and `orca-ide serve` is the Linux server-only build. On packaged macOS, `orca serve` defaults to the desktop app's own server.
   - **Provider child processes** per agent (see section 3).
   - **An `orca` CLI** (`out/cli/index.js`) that talks to the runtime. Agents themselves can call it.
   - **Sources:** [daemon AGENTS.md](https://raw.githubusercontent.com/stablyai/orca/main/src/main/daemon/AGENTS.md), [remote-servers doc](https://orca.dev/docs/remote-servers), [package.json](https://raw.githubusercontent.com/stablyai/orca/main/package.json). **Support:** direct, plus **[Interp]** for the overall picture.
4. **Claim:** UI↔backend wire.
   - A transport-agnostic RPC layer, `src/main/runtime/rpc/`. Transports are a Unix socket, WebSocket (`ws-transport.ts`) and a relay transport.
   - Requests have the shape `{id, authToken, method, params, …}` and responses are `{id, ok, result|error, _meta:{runtimeId}}`, with streaming results.
   - The WebSocket transport is a plain `ws://` HTTP+WS server with per-device tokens. A comment says "E2EE runs above this layer".
   - It also has pre-auth timeouts, source-address admission, a 128 connection cap, 15 s heartbeats and a max frame size.
   - **Sources:** [rpc/core.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/runtime/rpc/core.ts), [transport.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/runtime/rpc/transport.ts), [ws-transport.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/runtime/rpc/transports/websocket/ws-transport.ts). **Support:** direct.
   - **[Interp]** The desktop renderer, local CLI, remote desktop client and phone all talk to the same runtime service through this one RPC surface. I did not trace the renderer↔main IPC path (Electron preload) separately.
5. **Claim:** The same runtime must work against "local repositories, remote servers, and SSH worktrees". Orca assumes no process, file or credential is local-only. **Source:** [CONTRIBUTING.md](https://raw.githubusercontent.com/stablyai/orca/main/.github/CONTRIBUTING.md). **Support:** direct. This is a design principle visible throughout the data model.

### 3. How it drives each agent (the core of the question)

Orca has **two surfaces per agent**, chosen per agent in Settings (Chat vs CLI):

- **Terminal mode:** the agent runs as the normal CLI in a `node-pty` terminal. Orca installs hooks and status lines, and parses OSC title events, to produce state dots. [Claude doc](https://orca.dev/docs/agents/claude-code), [supported agents](https://orca.dev/docs/agents/supported).
  - The README says "Works with any CLI agent — if it runs in a terminal, it runs in Orca."
  - Roughly 40 CLIs are listed. Deep integrations (hooks, usage, hot-swap) exist for Claude, Codex, Cursor, Muse and ZCode. Many are "auto-setup" only.
- **Structured chat ("native chat"):** Orca's own transcript and composer, "communicates directly with the agent and keeps session state in Orca". It covers about 20 agents. WSL and SSH sessions fall back to terminal-backed chat. [native-chat doc](https://orca.dev/docs/agents/native-chat)

**Claude (structured):**

1. **Claim:** Uses the official **Claude Agent SDK** `query()` in streaming-input mode.
   - It is lazy-imported. The prompt is an async inbox queue of user messages.
   - Orca overrides `pathToClaudeCodeExecutable` with the **user's own installed `claude`**. A comment says the SDK would otherwise fall back to a bundled binary that is not installed.
   - It supplies its own `spawnClaudeCodeProcess` so Orca's process host and tree reaper own the child.
   - **Source:** [claude-stream-json-connection.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/claude/claude-stream-json-connection.ts). **Support:** direct. **Confidence:** high.
2. **Claim:** Permission prompts and questions arrive through the SDK's `canUseTool` callback and the `onUserDialog` hook.
   - Each prompt is registered in a `ClaudePromptRegistry` keyed by `requestId`/`toolUseId`.
   - The registry holds a `settle(PermissionResult)` function that resolves the SDK's promise.
   - It carries kind (`approval` or `question`, e.g. `AskUserQuestion`), tool input, SDK permission `suggestions`, the owning subagent id, and the matched ask rule.
   - Claims prevent an abort and an answer from both settling the same request.
   - The code comment says "none of this state is reconstructed from the transcript".
   - **Sources:** [claude-prompt-registry.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/claude/structured/permissions/claude-prompt-registry.ts), [stream-json-connection](https://raw.githubusercontent.com/stablyai/orca/main/src/main/claude/claude-stream-json-connection.ts). **Support:** direct.
   - **[Infer]** Pending prompts live only in process memory, so they cannot survive a provider process restart.
3. **Claim:** Permission modes are Ask/Accept-edits/Auto/Full access (and Plan). They map to Claude launch flags: `ask → default`, `accept-edits → acceptEdits`, `auto → auto`, `full-access → --dangerously-skip-permissions`. **Sources:** [supported agents](https://orca.dev/docs/agents/supported), [issue #44021](https://github.com/stablyai/orca/issues/44021) (reporter's reading of the bundle; issue now closed). **Support:** doc direct, mapping from a reporter. **Confidence:** medium. See limits in finding 8.
4. **Claim:** Interrupt and resume.
   - **Stop** ends the Claude *process*, "including background commands and subagents". Codex gets a stop request, and Orca kills the process if Codex refuses or never answers.
   - Queued follow-up messages are held in the UI and either sent when the turn ends or "steered" into the running turn.
   - Restart behaviour: working chats auto-resume after an Orca restart. The agent runs "under the terminal daemon where it can, so it outlives a restart" (`relayChatKey`, "handedOff"). **Sources:** [native-chat doc](https://orca.dev/docs/agents/native-chat), [stream-json-connection](https://raw.githubusercontent.com/stablyai/orca/main/src/main/claude/claude-stream-json-connection.ts). **Support:** direct.
5. **Claim:** The model list for Claude comes from the installed CLI on that host, not a hardcoded list. **Source:** native-chat doc. **Support:** direct.

**Codex (structured):**

1. **Claim:** Launches `codex … app-server` as a long-lived child over **stdio, newline-delimited JSON-RPC**. Launch args are `[...prefixArgs, ...orcaHooksOff, ...userArgs, 'app-server']`.
   - On start it sends `initialize` with `clientInfo {name:'orca_desktop'}`, `capabilities.experimentalApi: true`, then an `initialized` notification.
   - Frames with `method`+`id` are server→client **requests** (approvals). Frames with `method` only are notifications. Frames with `id` only are replies.
   - Requests carry a timeout (default 30 s) and a monotonically increasing id. After a reattach, new ids start above the previous app's.
   - **Sources:** [codex-structured-launch-resolution.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/structured/launch/codex-structured-launch-resolution.ts), [handshake](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/app-server/codex-app-server-handshake.ts), [record-dispatch](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/app-server/codex-app-server-record-dispatch.ts), [connection](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/app-server/codex-app-server-connection.ts). **Support:** direct. **Confidence:** high.
2. **Claim:** Permission policy is set **on the thread RPC**, not by CLI flags. Orca *drops* the user's `--yolo`, `--sandbox`, `--ask-for-approval`, `--profile`, `--cd` and permission `-c` overrides in chat mode. It comments "Accept only root CLI options; Orca sets permissions on the thread RPC". The capabilities record says `approvalEnforcement: 'provider'`. Approvals arrive as server requests that Orca renders as cards. **Sources:** [codex-structured-launch-args.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/structured/launch/codex-structured-launch-args.ts), [agent definition](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/structured/launch/codex-structured-agent-definition.ts). **Support:** direct for the policy path. **[Infer]** the exact approval method names (e.g. `…/requestApproval`) were not read.
3. **Claim:** Codex can have **pooled shared app-servers** and a "relay" so a running agent can be re-attached after Orca restarts. Files include `shared-servers/`, `codex-app-server-relay.ts` and `codex-relay-ack-floor.ts`. **Source:** directory listing and the launch-resolution comments ("Threads share pooled app-servers, which the terminal daemon doesn't run."). **Support:** direct but shallow. I did not read the relay code.
4. **Claim:** Codex thread resume uses the native thread id taken from the durable record (`resumeThreadId = head.handle.nativeId`). The code comment says "a resume must name the thread this session actually proved — never one a caller asks for, which is how a resume becomes a fork wearing a resume's name". **Source:** launch-resolution file. **Support:** direct.

**Other agents:** the README and docs list structured chat for ~20 agents. The DeepSeek Harness doc names the ACP protocol (`dsh --profile acp`); `src/main/acp/` exists. I did not inspect it or the other providers' wire protocols (OpenCode, Grok, Cursor, Gemini, Pi…). **[Interp]** Each provider has its own adapter, with ACP used where available.

**Terminal fallback is real.** Terminal-backed Chat UI is "a transcript view over an agent running in a terminal". **Source:** native-chat doc.

### 4. Projects, sessions, messages, isolation, state, cross-agent

1. **Claim:** Isolation is `git worktree`.
   - Each task gets its own worktree, branch and agent tabs.
   - Base ref is usually `origin/main`. There is a "start-from ref", and child worktrees are only a sidebar nesting.
   - Gitignored deps/secrets are handled by "Worktree Shared Paths", `orca.yaml` `worktree.sharedDirectories` (links) and `.worktreeinclude` (copies). On macOS it uses APFS clone-copy where possible.
   - It also supports **folder workspaces** (not every workspace is a git worktree), SSH hosts and remote servers.
   - **Sources:** [worktrees doc](https://orca.dev/docs/model/worktrees), [AGENTS.md](https://raw.githubusercontent.com/stablyai/orca/main/AGENTS.md). **Support:** direct.
2. **Claim:** The session model is a durable `AgentSessionRecord` (schema v2), separate from terminal tabs.
   - Fields: `sessionId`, `location {executionHostId, wslDistro, workspaceId, workspaceKind:'git-worktree'|'folder'}`, `provider`, `providerHandleChain` (a chain of native ids, with the "head" being the resumable one), `accountHome`, `launchDirectory`, `options` (model/effort), `permissionMode`, `conversationName`, `forkedFrom`, `lastTurn`, `rewind`, plus a **lease**.
   - The lease has a monotonically increasing `runtimeFence`, `ownerProcess` identity (pid, start time, spawnToken), HMAC claim status (`reserved|live|conflicted|released`) and death evidence. This gives single-writer authority for a session.
   - The doc comment says "Identity pins location, provider and account home independently of terminal tabs; the lease separately grants one process writer authority."
   - **Source:** [agent-session-record.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/shared/agent-session/lifecycle/agent-session-record.ts). **Support:** direct. **Confidence:** high.
3. **Claim:** Messages are stored in a **journal** of reduced "render items" with epochs, sequence numbers and revisions.
   - The wire protocol (`structured.v1`, plain JSON with optional additions) has history pages (`tail|before|after`, 40/75/200 limits).
   - Clients subscribe live with `snapshot | batch | reset | end` events carrying cursors and a fence. A comment says "Publish cursor-qualified current reduced states, not deltas, so duplicate batches converge."
   - It also carries queued drafts, background tasks, turn activity, and context usage.
   - Mixed-version clients and hosts are explicitly supported through additive optional fields (`docs/reference/remote-wire-compatibility.md` is referenced).
   - **Source:** [agent-session-wire.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/shared/agent-session/agent-session-wire.ts). **Support:** direct.
4. **Claim:** Storage.
   - The unified journal is SQLite: `agent-session-journal.db` (tables `agent_session_records` and `journal_rows`), plus `agent-session-domain.db` and profile state (`profile-state.db`, older `orca-data.json`).
   - These sit under the app `userData` dir (macOS `~/Library/Application Support/orca/…`, with profiles under `profiles/local-default/`).
   - A user measured a 846 MB journal on Windows after about 107 sessions, and another reported about 16 GB on macOS.
   - **Sources:** [issue #35694](https://github.com/stablyai/orca/issues/35694), [issue #44021](https://github.com/stablyai/orca/issues/44021), [DeepWiki persistence page](https://deepwiki.com/stablyai/orca/2.2-persistence-layer). **Support:** from user reports and a third-party wiki. I did not read the persistence source (`user-data-path.ts` showed up in search only). **Confidence:** medium.
5. **Claim:** Orca also **reads each CLI's own on-disk transcripts** (`~/.claude`, `~/.codex/sessions`, OpenCode's `opencode.db`, etc.) for "Agent Session History", searchable across hosts. Resume from history runs the CLI's native resume command in a new terminal. **Source:** [session-history doc](https://orca.dev/docs/agents/session-history). **Support:** direct.
6. **Claim:** A conversation can move between **surface** (chat ⇄ terminal) and between **agents/models**:
   - *Chat ⇄ terminal:* "Continue in terminal" or "Continue in chat" starts a *new* session with a copy of the conversation. The original stays unchanged. Orca refuses to send from chat while a terminal agent may still be writing to the same conversation.
   - *Fork:* "Fork from this response" for Claude and Codex.
   - *Rewind:* "Rewind to here" (Codex rewinds the whole turn).
   - *Hand off to agent:* a different harness. The session record has `pendingProviderSwitch`, `providerHandoff` and `previousHandleChain`.
     - The switch applies after the running turn settles.
     - The next turn carries "budgeted conversation context" into the new harness. An inline "harness-switched" divider row is written.
     - Switching back before sending restores the native session.
     - The helper `isAgentSessionProviderSwitchReleased()` suggests the feature is gated.
   - *Model change mid-session:* Claude and Codex pills send live options.
   - **Sources:** native-chat doc, [agent-session-provider-switch.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch.ts). **Support:** direct. **[Interp]** Cross-agent continuity is **lossy context replay**, not a shared native session.

### 5. Common abstraction over agents

1. **Claim:** There is a per-agent `StructuredAgentDefinition` with:
   - an `agent` id,
   - a `handleTransport` namespace,
   - an `accountHomeVariable` (e.g. `CODEX_HOME`),
   - a `managedRuntime` (Orca-downloaded CLI),
   - a `capabilities` record, and
   - `restingOptions`.
   - Capability keys seen for Codex: `rewind`, `fork: 'checkpoint'`, `compact`, `mcpServers`, `threadGoal`, `contextUsage`, `imagePrompts`, `steering: 'inject'`, `approvalEnforcement: 'provider'`.
   - **Source:** [codex-structured-agent-definition.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/structured/launch/codex-structured-agent-definition.ts). **Support:** direct. **Confidence:** high.
2. **Claim:** Each provider is adapted into the **same session/journal/wire model** (`AgentSessionRecord`, `AgentJournalRenderItem`, `AgentSessionSubscribeEvent`). Things like approvals (`AgentSessionAwaitedApproval {tool, input}`), questions, queued messages, background tasks and subagents are provider-neutral wire types. **Source:** [agent-session-wire.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/shared/agent-session/agent-session-wire.ts). **Support:** direct. Provider-specific code stays under `src/main/<agent>/`, e.g. `claude/`, `codex/`, `cursor/`, `copilot/`, `antigravity/`.
3. **Claim:** The abstraction is **not a thin interface.** It is a large capability-negotiated protocol. **[Infer]** from the file counts (Claude alone has about 20 subdirs, Codex's `structured/` has 10) and the number of provider-specific launch, permission, trust, hook and account modules. Matching cross-provider behaviour (`/compact`, fork, rewind, steering, plan mode) is done per provider.
4. **Claim:** There is a second layer for **orchestration** between agents.
   - A **Run** (namespace and coordinator inbox) holds **Tasks** (with dependencies and states), **Dispatches** (one attempt on a terminal, which is "lifecycle authority for `worker_done`"), **Messages** (`status|dispatch|worker_done|escalation|question|heartbeat`) and **Decision gates**.
   - Workers are spawned via `orca orchestration worker-start --agent … --worktree new-child`, nesting up to depth 4 by default.
   - The coordinator is an agent that uses the `orca` CLI as its tool surface. Orca wakes it when a worker reports.
   - Worker permission prompts are escalated as messages. By default only a human can allow them. A setting lets coordinators approve or deny with a reason.
   - **Source:** [orchestration doc](https://orca.dev/docs/cli/orchestration). **Support:** direct.

### 6. Authentication

1. **Claim:** Orca does not implement model-provider login for Claude or Codex. It uses the user's installed CLI and its existing login, e.g. "Orca picks up `~/.claude` automatically".
   - For the Claude SDK path Orca builds a **scrubbed child env** ("Always supply scrubbed env to prevent ambient auth leaks; only launch.env may pin CLAUDE_CONFIG_DIR"). It also has a "rejected API key" filter.
   - For Codex it sets `CODEX_HOME` per account.
   - **Sources:** [claude doc](https://orca.dev/docs/agents/claude-code), [stream-json-connection](https://raw.githubusercontent.com/stablyai/orca/main/src/main/claude/claude-stream-json-connection.ts), [launch-resolution](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/structured/launch/codex-structured-launch-resolution.ts). **Support:** direct.
2. **Claim:** **Managed accounts** with one-click hot-swap exist for Claude and Codex (and Cursor, OpenCode, Antigravity profiles). Each account has its own home or config folder. Orca can move a Codex thread between account homes on resume (`moveCodexThreadIntoAccountHome`). **Sources:** claude doc, launch-resolution. **Support:** direct. **Missing:** I did not verify where or how credentials are stored by Orca's account manager (it has `src/main/claude-accounts/` and `credentials/`), nor whether it copies tokens.
3. **Claim:** On a remote server, logins do not carry over. "A login on your laptop does not automatically carry over to the server." Headless hosts need `orca account add --agent claude|codex`. **Source:** [remote-servers doc](https://orca.dev/docs/remote-servers). **Support:** direct.
4. **Claim (DM Bench relevance, external primary source):** Anthropic's published policy says developers building products "including those using the Agent SDK, should use API key authentication… Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users." **Source:** [Claude Code legal & compliance](https://code.claude.com/docs/en/legal-and-compliance). **Support:** direct quote. **Confidence:** high on the wording.
   - **[Infer]** Orca's Claude path (Agent SDK → user's own `claude` binary logged in with their subscription) sits in a grey area under that wording. I have not seen a ruling, and one secondary source (gpts24, 2026-10-15) says Anthropic confirmed continuity for subscribers running the SDK/`claude -p`; I did not verify that against a primary source. **Treat as a real legal risk to resolve before copying.**
   - Terminal-mode (spawning an unmodified `claude` TUI in a PTY) is the safer reading.

### 7. Remote and mobile

1. **Claim:** The architecture is **"the desktop (or `orcad` server) is the source of truth; clients are views."** The mobile doc says "the paired desktop remains the source of truth" and "Chat UI is a view over the paired desktop session, not a separate cloud agent." **Source:** [mobile doc](https://orca.dev/docs/mobile). **Support:** direct.
2. **Claim:** Pairing and transport.
   - A pairing code or QR is created on the desktop. Mobile offers expire after 10 minutes and runtime-client offers after 1 hour.
   - Exchanging it issues a per-device token. Authorization persists until revoked. Revocation terminates that client's sockets immediately (`terminateClientConnections`).
   - Paths: direct/LAN/Tailscale WebSocket, or **Orca Relay** (a cloud relay, sign-in required) with `mobile-desktop-relay/` and `mobile-cloud-relay/` modules. Relay credential cleanup is "queued durably".
   - A paired desktop can also deliver mobile **web UI/JS bundles** over the authenticated connection, checked against manifest hashes. The docs admit there is no separate publisher signature.
   - Push notifications come from `cloud/apps/push`.
   - **E2EE** "runs above" the WebSocket layer (per the code comment). `tweetnacl` is a dependency; I did not read the E2EE protocol.
   - **Sources:** [mobile doc](https://orca.dev/docs/mobile), [ws-transport.ts](https://raw.githubusercontent.com/stablyai/orca/main/src/main/runtime/rpc/transports/websocket/ws-transport.ts), [package.json](https://raw.githubusercontent.com/stablyai/orca/main/package.json), repo tree. **Support:** direct, except E2EE details (**[Infer]**).
3. **Claim:** The phone can read workspace files, send terminal input and control agents on the paired host. The docs say "Pairing is not an enterprise read-only or per-repository sandbox." There is "no guaranteed immediate revocation across offline hosts." **Source:** mobile doc. **Support:** direct.
4. **Claim:** Phone offline behaviour: chat sends queue on the phone and send in order when it reconnects. Recent messages survive relaunch. When the desktop closes, a direct/LAN session drops until it reopens. **Source:** mobile doc. **Support:** direct.
5. **Claim:** **Remote Orca Server**: another machine runs the runtime (projects, worktrees, terminals, accounts, agent sessions). The laptop is only UI. It is reached over Tailscale, a LAN or an SSH tunnel. Each client gets a revocable token. It refuses public-internet sources unless allowed. `orca serve` can install a LaunchAgent or systemd service. Direct SSH workspaces without an Orca runtime are a weaker mode (no structured chat). **Source:** [remote-servers doc](https://orca.dev/docs/remote-servers). **Support:** direct.

### 8. Known limitations and open issues relevant to a builder

Issue state matters and changed under me: search snippets showed #44021 as open, but fetching it showed **CLOSED (completed 2026-12-01)**.

1. **Permission-mode plumbing is the recurring weak spot** (all against Claude structured chat):
   - **#44021 (closed)** reported that picking a permission mode in a live chat only persisted to the session record and was never sent to the running Claude. No `set_permission_mode` control request followed, so it applied only on the next spawn. It also reported that Full access silently fails under managed `disableBypassPermissionsMode`. [issue](https://github.com/stablyai/orca/issues/44021)
   - Search results also surfaced (I did not open each): #30032 (a resumed chat launched with `--permission-mode default` although the stored mode was `auto`), #25559 (no Auto mode), #57203 (Full access picked mid-reply doesn't apply, and the chat doesn't say so), #46910 and #48401 (Plan mode in a Full-access chat prompts for every tool call), #55118 (auto-mode classifier denials have no human review path in bot chats).
   - Orca's own docs now say "A permission choice affects the next turn; work already running keeps the permission it started with."
   - **[Interp]** Permission state is split across three places (the SDK/CLI process, the Orca record and the UI). Keeping them in agreement across restarts, resumes, mid-turn changes and org policy is hard.
2. **Storage growth is unmanaged.** #35694 (open) reports 16 GB on macOS and 846 MB for the journal DB on Windows, with no in-app view or cleanup. #17776 reports orphaned worktree/session rows never swept after a project is deregistered. **Support:** issue text. **Confidence:** medium.
3. **Feature surface vs polish.** The README says "the changelog is the real feature list" and "this list is perpetually behind", with about 11k open issues. Several structured-chat behaviours rely on version gates (Copilot ≥1.0.88, Kimi ≥2.5.0, Gemini ≥0.68.0, Kiro ≥3.1.0, Hermes ≥0.23.0, Qwen ≥0.16.0). **Source:** native-chat doc.
4. **Structured chat is not available everywhere.** WSL and SSH sessions fall back to terminal-backed chat. Agents without an implementation stay terminal-only. Structured chat tabs "have no in-place terminal view"; going back means forking into a new terminal session. **Source:** native-chat doc.
5. **Concurrency hazards with the user's own terminal CLI.** Chat refuses to send "if the same conversation is open in a terminal that might still be writing to it". Orca must prove the terminal agent has exited. **Source:** native-chat doc.
6. **Trust boundary defaults are permissive.** New terminal launches are pre-filled with permission-bypass flags (`--dangerously-skip-permissions`, `--dangerously-bypass-approvals-and-sandbox`, `--yolo`…). There is a Manual/Yolo/Auto switch in Settings. **Source:** [supported agents](https://orca.dev/docs/agents/supported). **Support:** direct.
7. **Cross-platform cost.** Windows and WSL support drives much of the process machinery (e.g. Rust helpers, named pipes, WSL hook relays, `windows-pty-native-capability` smoke). I'm not scoring this; it is a cost DM Bench avoids by being macOS-first. **Support:** repo workflow and script names only.

## Design choices worth copying (with evidence)

1. **Use the official programmatic channel per agent instead of scraping a terminal.**
   - Claude through the Agent SDK `query()` with `canUseTool`, and Codex through `codex app-server` JSON-RPC over stdio, give typed permission requests, interrupts and resume handles.
   - Evidence: [stream-json-connection](https://raw.githubusercontent.com/stablyai/orca/main/src/main/claude/claude-stream-json-connection.ts), [codex handshake](https://raw.githubusercontent.com/stablyai/orca/main/src/main/codex/app-server/codex-app-server-handshake.ts).
2. **Point the SDK at the user's installed CLI** (`pathToClaudeCodeExecutable`) and take the model list from that CLI, so new models and the user's auth appear without an app update. Evidence: same Claude file; native-chat doc.
3. **Own the child process.** Inject `spawnClaudeCodeProcess`, track process identity (pid, start time, spawn token), reap the whole process tree, and prove exit before declaring a session dead. Evidence: `ProviderProcessSpawner`, `createClaudeChildTreeReaper`, `rootVerdict`, and the `AgentSessionLease.deathEvidence` type.
4. **A durable, provider-neutral session record, separate from UI tabs.** Provider, handle chain, account, launch directory, options and permission mode are all in the record. Resume identity comes **from the record, never from the caller**: "a resume must name the thread this session actually proved". Evidence: `agent-session-record.ts`, launch-resolution.
5. **A cursor-based journal and reduce-to-current-state wire protocol** (`snapshot|batch|reset` with epochs, sequence numbers and a fence). It is idempotent and tolerates duplicates, and the same stream serves desktop, phone and remote with little extra work. It is also additive-only across versions. Evidence: `agent-session-wire.ts`. **[Infer]** This is what makes the later phone milestone cheap.
6. **A per-agent capability record** (`rewind`, `fork`, `compact`, `steering`, `approvalEnforcement`, …) so the UI only offers what a provider supports. Evidence: `codex-structured-agent-definition.ts`.
7. **Keep the agent running outside the UI process.** The terminal daemon or provider relay lets agents outlive an app restart, and the UI reattaches. Evidence: `relayChatKey`/`handedOff`, `daemon/AGENTS.md`, `codex-app-server-relay.ts`.
8. **Runtime/UI split with one RPC surface.** A headless `orcad` runtime plus thin clients (desktop, CLI, phone, remote). Per-device revocable tokens, pre-auth timeouts, source-address admission and heartbeat. Evidence: `rpc/transport.ts`, `ws-transport.ts`, the pairing contracts in `rpc/core.ts`.
9. **A "queue / steer" model for follow-up messages**, with an explicit "Not sent / Retry / unconfirmed" state that checks the provider transcript to avoid duplicates. Evidence: native-chat doc ("Orca checks the provider transcript and settles the send when it can prove that the message arrived").
10. **Fork, rewind and "continue in other surface" create new sessions rather than mutating the original.** This is simple to reason about. Evidence: native-chat and session-history docs.
11. **Worktree hygiene** for new checkouts: `.worktreeinclude` copy list, `orca.yaml` shared dirs and APFS clone-copy. Evidence: [worktrees doc](https://orca.dev/docs/model/worktrees).
12. **Treat "folder" workspaces as first-class** (not everything is a git worktree). Evidence: `workspaceKind: 'git-worktree' | 'folder'`, AGENTS.md.

## Design choices that look like traps (with evidence)

1. **Three-way permission state (CLI flags, session record, UI) drifting apart.** See finding 8.1: #44021, #30032, #57203. If you copy structured chat, make the permission mode a live control request or an explicit "applies next turn" state from day one. Prefer one source of truth, and surface refusals such as managed `disableBypassPermissionsMode`.
2. **Subscription auth through the Agent SDK.** The Anthropic policy quote in finding 6.4 is the risk. Orca's approach may be fine for the unmodified-CLI path but is unverified for the SDK path. Resolve this before building on it. A fallback is the terminal mode or `claude -p` with the user's CLI, with your own policy review.
3. **Premature breadth.** About 40 agents, with structured adapters for about 20, plus a browser, emulators, computer-use, bots, plugins, Slack/Linear connectors, dictation, a cloud relay and so on. The result is about 11k open issues, 33 runtime subdirs and a ratchet-based CI farm. DM Bench's stated scope (Claude Code and Codex, macOS first) can take just the Claude and Codex adapters and the common record. This is **[Infer]** from repo scale.
4. **Lease/fence/HMAC-claim machinery.** The record has `runtimeFence`, claim keys, death evidence, "unreconciled" flags and "minimumNextFence". It exists to solve multi-host and multi-process ownership of one session (see `daemon/AGENTS.md`'s account of 23 defects in one ownership scheme). If DM Bench has one desktop owner for now, a much simpler single-owner lock would do, but design the record so a fence can be added. **[Infer]**
5. **Unbounded local journal.** Full render-row journals plus per-outcome tables grew to hundreds of MB. Design retention, compaction and a storage view from the start (#35694). Orphan sweep on project removal too (#17776).
6. **Pre-filled bypass flags as defaults.** Orca prefills `--dangerously-skip-permissions` / `--yolo` for new launches. That is convenient but risky for a first-run experience on someone else's repo. See the supported-agents doc.
7. **Terminal and chat co-ownership of one conversation.** Orca needs an "is the terminal still writing?" proof before chat can send. A GUI-only app (no terminal shown) avoids this class of problem, so don't import the terminal-hybrid complexity unless needed. Evidence: native-chat doc.
8. **Phone as a trust-boundary extension.** A paired phone can read files and send terminal input. The desktop can ship JS to the phone without a separate signature. Revocation across offline hosts is best-effort. The docs say this themselves. Plan scoped permissions and per-device capability limits earlier than Orca did. Evidence: mobile doc "Access and trust".
9. **Reading the CLI's private on-disk transcripts** (`~/.claude`, `~/.codex/sessions`, `opencode.db`) for history, plus a "check the transcript to prove delivery" path. These formats are undocumented and change with CLI versions; Orca gates per-version. Evidence: session-history doc, native-chat doc version gates.

## Contradictions

- Search summaries described issue #44021 as open; fetching the issue shows **closed/completed on 2026-12-01**. The failure modes it described may be fixed on current `main`; I did not verify this against the code.
- Issue #44021's quotations come from minified bundle names (`agent-session-attachment-store-registry-*.js`), not source paths. They may not match current `main`.
- The repo `package.json` version on `main` is 1.4.214, while the newest GitHub release is v1.4.292 (version bumps are cut separately by the release workflow per CONTRIBUTING). I read this as a release-process artifact, not a conflict, but did not confirm.
- The `orca.dev` homepage lists about 25 agents; the README and docs list about 40. The site and docs are out of step with each other and I treat the docs and README as more current.

## Missing evidence

- Renderer↔main IPC details (preload, contextBridge); I only saw the runtime RPC layer.
- The E2EE protocol between phone and desktop, and the Orca Relay server design (the relay code and `cloud/` were only listed, not read). Licence of `cloud/`.
- Exact Codex approval request methods and how Claude `onUserDialog` kinds are rendered.
- Wire protocols for the other ~18 structured agents (ACP vs bespoke) and the `src/main/acp/` module.
- Where managed-account credentials are stored and whether tokens are copied (relevant to Anthropic's "may not collect, store, or intermediate Claude.ai credentials" language).
- Whether the star count is organic; real DAU or adoption numbers.
- Whether permission issues #30032, #57203, #46910, #48401 and #55118 are still open (only seen in search snippets).
- Any ruling or primary Anthropic statement on SDK + user's own `claude` binary + subscription login.
- Performance and memory under many parallel agents beyond the repo's benchmark script names.

## Sources

- Kept: Orca homepage (https://orca.dev/): product identity, feature list.
- Kept: `stablyai/orca` GitHub API (https://api.github.com/repos/stablyai/orca) and releases API: licence, dates, activity, counts.
- Kept: README, AGENTS.md, CONTRIBUTING.md, `package.json` (https://github.com/stablyai/orca): stack, deps, norms.
- Kept: Source files:
  - `src/main/claude/claude-stream-json-connection.ts`
  - `src/main/claude/structured/permissions/claude-prompt-registry.ts`
  - `src/main/codex/app-server/*` (connection, handshake, record-dispatch, client)
  - `src/main/codex/structured/launch/*` (resolution, args, agent-definition)
  - `src/shared/agent-session/agent-session-wire.ts`
  - `src/shared/agent-session/lifecycle/agent-session-record.ts`
  - `src/shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch.ts`
  - `src/main/runtime/rpc/{core,transport}.ts`
  - `src/main/runtime/rpc/transports/websocket/ws-transport.ts`
  - `src/main/daemon/AGENTS.md`
- Kept: Docs on orca.dev: [native-chat](https://orca.dev/docs/agents/native-chat), [supported agents](https://orca.dev/docs/agents/supported), [claude-code](https://orca.dev/docs/agents/claude-code), [session history](https://orca.dev/docs/agents/session-history), [orchestration](https://orca.dev/docs/cli/orchestration), [remote servers](https://orca.dev/docs/remote-servers), [mobile](https://orca.dev/docs/mobile), [worktrees](https://orca.dev/docs/model/worktrees).
- Kept: GitHub issues [#44021](https://github.com/stablyai/orca/issues/44021) and [#35694](https://github.com/stablyai/orca/issues/35694) (fetched). Other issue numbers cited come from search snippets only.
- Kept: Anthropic Claude Code legal & compliance (https://code.claude.com/docs/en/legal-and-compliance): policy on subscription auth, quoted directly.
- Deprioritized: DeepWiki persistence page, deja-vu guide, local-ai how-to: used only as secondary pointers for DB file names.
- Rejected: tomrochette.com, ramonchancay.me, topgit.dev, ir.adyog.com and other articles about Orca: secondary, not needed given primary sources. Also the unrelated `orca-cli/orca`, `araa47/orca` and similar same-name repos.
- Not run: `source_check` was not used. I read original source files and docs directly instead.

## Next steps

1. Read `src/main/claude/structured/` (lifecycle, turns, dispatch) and `src/main/codex/structured/turns/` to see how permission modes are applied live. Confirm whether #44021 is truly fixed.
2. Get a legal read, or ask Anthropic, on a GUI front end that spawns the user's own `claude` via the Agent SDK with subscription login. Compare with a terminal-only or `claude -p` approach.
3. Read the phone pairing and E2EE code (`src/main/runtime/rpc/server/pairing/`, `mobile-desktop-relay/`, `shared/remote-runtime/`) and `docs/reference/remote-wire-compatibility.md` before designing the phone milestone.
