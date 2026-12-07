# Research: Supported ways for a third-party app to drive Claude Code programmatically

> **Checked 2026-12-06.** This file was written from documentation. On 6 December 2026 its claims were checked by running Claude Code 2.1.337 in the terminal and through the TypeScript Agent SDK 0.3.337; see [`claude-code-terminal-check.md`](claude-code-terminal-check.md). Where the two differ, the check holds.

Scope: DM Bench milestone 1, a macOS GUI that runs Claude Code in the background, draws everything it emits as its own UI, and uses the user's existing Claude Code login.

Currency: all sources below were fetched during this research run. The newest versions seen were Claude Code v2.1.337, TypeScript Agent SDK 0.3.337 and Python Agent SDK 0.2.178 (which bundles CLI 2.1.318). The newest dated artifacts seen were from 2026-12-04. These surfaces change almost daily. Many documented behaviours carry "requires v2.1.2xx/3xx" notes, so DM Bench should pin a version and feature-detect.

Labels used: **[doc]** = Anthropic says this directly · **[interp]** = my reading of Anthropic's text · **[inference]** = my own conclusion, not stated by any source.

---

## Summary

There are three official routes, and all of them run the same Claude Code binary as a child process that talks NDJSON over stdio:

1. **Claude Agent SDK, TypeScript.** This is the richest and most current route.
2. **Claude Agent SDK, Python.** It has the same model, slightly fewer controls, and lags the TypeScript SDK by about 20 CLI versions.
3. **The CLI's print mode** (`claude -p --input-format stream-json --output-format stream-json`). This is the same engine without the library. Its control protocol (permission prompts, interrupt, model changes) is **not documented** as a standalone interface.

ACP (Agent Client Protocol) reaches Claude Code only through `@agentclientprotocol/claude-agent-acp`, an adapter maintained by **Zed Industries**, not Anthropic. It wraps the TypeScript Agent SDK.

Two other Anthropic surfaces exist but don't fit the brief:
- `claude mcp serve` exposes only tools, not the agent loop.
- Remote Control is Anthropic's own phone and web client, with no public protocol.

**Authentication is the decision-critical point:**
- The SDK pages still say third parties may not "offer claude.ai login" without approval.
- Anthropic's Legal & Compliance page, since about late August 2026, also says the rules do not prevent "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
- DM Bench's design (spawn the user's unmodified Claude Code, never touch their credentials) appears to fall under that carve-out [interp]. Anthropic has not confirmed this for desktop GUI wrappers, so get written confirmation.

---

## Findings

### A. The routes

1. **Claim:** The Agent SDK (TypeScript `@anthropic-ai/claude-agent-sdk`, Python `claude-agent-sdk`) "runs the Claude Code binary" and gives you Claude Code's tools, permissions, sessions, hooks, skills, commands, memory and plugins.
   - **Checked 2026-12-06:** SDK 0.3.337 did bundle Claude Code 2.1.337 and ran that copy without a word when `pathToClaudeCodeExecutable` was unset; given a path, it ran exactly that binary, even an old 2.1.222, without checking its version. See [check, L1–L3](claude-code-terminal-check.md#setup-and-login).
   - The TypeScript SDK bundles a native `claude` binary through optional npm dependencies. Its version tracks the CLI (SDK 0.3.N bundles CLI 2.1.N).
   - `pathToClaudeCodeExecutable` points the SDK at a separately installed binary instead.
   - **Sources:** [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview), [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript). **Support:** direct evidence. **Confidence:** high.
2. **Claim:** Print mode is the documented way to "drive the same agent loop from a language other than Python or TypeScript".
   - **Checked 2026-12-06:** The SDK route was observed spawning `claude --output-format stream-json --verbose --input-format stream-json --permission-prompt-tool=stdio`, so the SDK does use that stdio control channel; driving `claude -p` through the channel directly was not tried. See [check, S10](claude-code-terminal-check.md#sessions).
   - `--input-format stream-json` plus `--output-format stream-json --verbose` gives a bidirectional NDJSON channel.
   - The docs describe the *output* events well.
   - The control channel the SDK uses on the same pipe is **undocumented**: the `initialize`, `can_use_tool`, `interrupt` and `set_permission_mode` requests, and `--permission-prompt-tool stdio`.
   - An open feature request (#111046, opened 2026-11-18, marked stale 2026-12-03) asks Anthropic to make it stable and document it. There has been no Anthropic response.
   - The documented CLI-only way to answer permission prompts is an **MCP tool** passed via `--permission-prompt-tool mcp__server__tool`.
   - **Sources:** [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview), [headless](https://code.claude.com/docs/en/headless), [CLI reference](https://code.claude.com/docs/en/cli-reference), [issue #111046](https://github.com/anthropics/claude-code/issues/111046). **Support:** direct evidence. **Confidence:** high.
3. **Claim:** The ACP route is third-party.
   - `agentclientprotocol/claude-agent-acp` (npm author: Zed Industries; Apache-2.0) "implements an ACP agent by using the official Claude Agent SDK".
   - It supports permission requests, TODO lists, nested subagent transcripts, slash commands, client MCP servers, and session fork/resume/list on ACP v2 (Preview).
   - It ships its own bundled `claude`, or uses one named by `CLAUDE_CODE_EXECUTABLE` (must be ≥ 2.1.328).
   - Its login methods include "Claude Subscription", which runs `claude auth login --claudeai`, and "Anthropic Console".
   - Anthropic does not publish an ACP adapter (no Anthropic doc or repo found).
   - **Sources:** [claude-agent-acp README](https://github.com/agentclientprotocol/claude-agent-acp), [src/auth-methods.ts](https://github.com/agentclientprotocol/claude-agent-acp/blob/main/src/auth-methods.ts), [Zed blog 2025-09-03](https://zed.dev/blog/claude-code-via-acp). **Support:** direct evidence. **Confidence:** high.
4. **Claim:** `claude mcp serve` "only exposes Claude Code's tools to your MCP client". It does not expose the agent loop, so it is unsuitable for DM Bench.
   - **Sources:** [MCP docs](https://code.claude.com/docs/en/mcp). **Support:** direct evidence. **Confidence:** high.

### B. Session lifecycle (start, stream, interrupt, resume, fork, storage)

5. **Claim:** Starting a session:
   - **Checked 2026-12-06:** Streaming input through an async-iterable prompt worked; such a query sends `system/init` at the start of every turn and none before the first prompt, while `initializationResult()`, `supportedModels()`, `supportedCommands()` and `getContextUsage()` answer before any prompt. See [check, S1](claude-code-terminal-check.md#sessions).
   - SDK: TypeScript `query({prompt, options})` returns a `Query` (an async generator plus control methods). Python uses `query()` or `ClaudeSDKClient`.
   - Multi-turn uses streaming input: TS `streamInput()` or an async-iterable prompt; Python `ClaudeSDKClient.query()`.
   - The TS "V2 session API" (`createSession`) was **removed in TS SDK 0.3.142**.
   - CLI: `claude -p … --input-format stream-json`, writing `{"type":"user","message":{...}}` lines to stdin.
   - **Sources:** [sessions](https://code.claude.com/docs/en/agent-sdk/sessions), [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript). **Support:** direct. **Confidence:** high.
6. **Claim:** Interrupting a turn:
   - **Checked 2026-12-06:** `interrupt()` stopped a running shell command and its process, then delivered a stopped `task_notification`, a tool result saying the call "was stopped while running", and a `result` with `terminal_reason: "aborted_tools"`; `interrupt_receipt_v1` is in `system/init.capabilities` but not in `initializationResult().capabilities`. The CLI signals, `backgroundTasks()` and `stopTask()` were not tried. See [check, Q1 and L10](claude-code-terminal-check.md#stopping-quitting-and-coming-back).
   - TS `interrupt()` and Python `interrupt()` are "only available in streaming input mode".
   - On the CLI, SIGINT ends the turn; SIGTERM exits with 143 and leaves the turn unfinished.
   - `system/init.capabilities` advertises `interrupt_receipt_v1` and similar values for feature detection.
   - TS also has `backgroundTasks()` (the Ctrl+B equivalent) and `stopTask()`.
   - **Sources:** [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [headless](https://code.claude.com/docs/en/headless), [Python reference](https://code.claude.com/docs/en/agent-sdk/python). **Support:** direct. **Confidence:** high.
7. **Claim:** Resuming and forking:
   - **Checked 2026-12-06:** `resume` worked in both directions and kept the session id but replays no history into the stream, and one Session run in the terminal and through the SDK at once forked its transcript without a warning, each side losing the other's turn. `forkSession` and `resumeSessionAt` were not tried. See [check, S5, S6 and S8](claude-code-terminal-check.md#sessions).
   - Continue the latest session: `continue`. Resume a specific one: `resume: <id>`. CLI: `--continue`, `--resume <id|path.jsonl>`.
   - Fork: `forkSession: true` / `--fork-session`. TS `forkSession(id, {upToMessageId})` branches from an earlier message.
   - Truncating resume: `resumeSessionAt` (Python `resume_session_at`).
   - Session helpers: `listSessions`, `getSessionMessages`, `getSessionInfo`, `renameSession`, `tagSession`; archive/unarchive in TS 0.3.325.
   - Running two processes on one session writes both into one transcript, which can lose messages. Use `--fork-session` to avoid this.
   - **Sources:** [sessions](https://code.claude.com/docs/en/agent-sdk/sessions), [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [CLI sessions](https://code.claude.com/docs/en/sessions), [TS changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md). **Support:** direct. **Confidence:** high.
8. **Claim:** Transcripts are JSONL files at `~/.claude/projects/<cwd with non-alphanumerics replaced by ->/<session-id>.jsonl`.
   - **Checked 2026-12-06:** The path held ("/" and "_" both became "-"), but the terminal's `/resume` picker never lists or finds SDK-started Sessions, so from the terminal they can be resumed only by id; the 30-day retention was not observed. See [check, S2, S5, S12 and N6](claude-code-terminal-check.md#sessions).
   - `$CLAUDE_CONFIG_DIR/projects/` replaces this path if set.
   - Names over 200 characters are truncated and given a hash.
   - Retention is 30 days by default (`cleanupPeriodDays`).
   - TS `persistSession:false` turns off writing.
   - A `SessionStore` adapter can mirror transcripts elsewhere.
   - SDK and terminal sessions share this store, so either can resume the other's sessions [interp].
   - **Sources:** [sessions](https://code.claude.com/docs/en/agent-sdk/sessions), [CLI sessions](https://code.claude.com/docs/en/sessions). **Support:** direct. **Confidence:** high.

### C. What the event stream contains

9. **Claim:** The TS `SDKMessage` union covers almost everything the terminal UI shows:
   - **Checked 2026-12-06:** With the options used, `session_state_changed`, `tool_use_summary`, `api_retry`, `informational`, `prompt_suggestion` and `tool_progress` never arrived, while `system/session_title_changed`, `tool_result_meta` on user messages, `unifiedWindows` in `rate_limit_event` and `local_command_outcome` arrived although `sdk.d.ts` declares none of them. See [check, C5–C15, W5 and N1](claude-code-terminal-check.md#the-conversation).
   - **Assistant output:** `assistant` messages, one per completed content block (text, `thinking`, `tool_use`); `user` messages carrying `tool_result`.
   - **Token-level streaming:** `stream_event` with raw API deltas (`text_delta`, `input_json_delta`, thinking deltas) when `includePartialMessages` is on.
   - **Turn end:** `result` with `total_cost_usd`, `usage`, `modelUsage`, `permission_denials`, `terminal_reason`, `session_id`.
   - **Session and system:** `system/init` (model, tools, MCP servers, plugins, slash commands, capabilities); `compact_boundary`; `status`; `api_retry`; `rate_limit_event`; `permission_denied`; `session_state_changed`; `commands_changed`; `prompt_suggestion`; `informational`.
   - **Hooks:** hook started/progress/response.
   - **Background work:** task started/progress/updated/notification (background Bash, subagents, MCP tasks); `tool_progress`.
   - **Account:** `auth_status`.
   - Python surfaces most of these as typed classes or `SystemMessage` subtypes. CLI `stream-json` emits the same objects as JSON lines.
   - **Sources:** [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [streaming output](https://code.claude.com/docs/en/agent-sdk/streaming-output), [headless](https://code.claude.com/docs/en/headless). **Support:** direct. **Confidence:** high.
10. **Claim:** These gaps matter for a GUI:
    - **Checked 2026-12-06:** All four held on Opus 5.5: thinking text came only with `display: "summarized"` (the terminal itself shows none by default, and `showThinkingSummaries` passed as SDK `settings` did nothing), subagents had no token streaming and their in-between text needed `forwardSubagentText`, neither route had todo tools, and `getContextUsage()` answered without a prompt. See [check, C3, C4, C12, C13 and C16](claude-code-terminal-check.md#the-conversation).
    - **(a) Thinking text:** on Opus 4.7 and later the API default is `display: "omitted"`. Set `thinking: {type:"adaptive", display:"summarized"}` to get thinking text at all.
    - **(b) Subagent streaming:** token-level stream events are emitted for the main session only. Subagent output arrives as complete messages tagged with `parent_tool_use_id`, and subagent text and thinking come through only with `forwardSubagentText` / `--forward-subagent-text`.
    - **(c) Todos:** todo and task tools (`TodoWrite`, `TaskCreate/Update/List`) appear as ordinary tool calls. Since v2.1.268 they are **not in the default tool set** on models newer than Opus 4.7, Sonnet 4.6 and Haiku 4.5 unless you opt in.
    - **(d) Context usage:** `/context`-style data comes from `getContextUsage()`. Costs are client-side estimates.
    - **Sources:** [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [streaming output](https://code.claude.com/docs/en/agent-sdk/streaming-output), [headless](https://code.claude.com/docs/en/headless). **Support:** direct. **Confidence:** high.

### D. Permission prompts and questions

11. **Claim:** In the SDK, both tool-approval prompts and Claude's clarifying questions (`AskUserQuestion`: 1–4 questions with 2–4 options each, optional HTML/markdown previews in TS) arrive at **one `canUseTool` callback**.
    - **Checked 2026-12-06:** Write, Bash, `AskUserQuestion` and `ExitPlanMode` requests all reached the one callback, and a request stayed pending for three minutes without a timeout. A bare deny message was not followed by Claude in one try, `interrupt: true` replaces it with Claude Code's own STOP text, the only rule among the `suggestions` was an exact-command rule saved to `localSettings`, and `setPermissionMode()` refused `bypassPermissions` for a Session not launched with `--dangerously-skip-permissions`. See [check, P4–P14](claude-code-terminal-check.md#permissions-and-questions).
    - The host replies with allow or deny, and can attach `updatedInput`, `updatedPermissions` (an "always allow" rule) or a deny message.
    - The callback "can stay pending indefinitely".
    - It is reached only after hooks, deny rules, the permission mode and allow rules (in that order) fail to decide the call.
    - `AskUserQuestion` is not available inside subagents.
    - Plan-mode edits and questions reach the callback even when an allow rule matches.
    - Modes are `default` / `acceptEdits` / `plan` / `dontAsk` / `bypassPermissions` / `auto`, changeable mid-session with `setPermissionMode()`.
    - MCP elicitations are a separate control request.
    - **Sources:** [user input](https://code.claude.com/docs/en/agent-sdk/user-input), [permissions](https://code.claude.com/docs/en/agent-sdk/permissions). **Support:** direct. **Confidence:** high.
12. **Claim:** CLI-only hosts have two options:
    - **Checked 2026-12-06:** The `-p` start mode was not isolated: with the user's settings loaded the SDK route started in the user's `auto` mode, and with `settingSources` that left the user's settings out it started in `default`. The CLI-only options were not tried. See [check, P12](claude-code-terminal-check.md#permissions-and-questions).
    - The documented MCP `--permission-prompt-tool`.
    - The undocumented `stdio` control protocol that the SDK uses internally.
    - `--permission-prompts host|none` (v2.1.259+) chooses whether prompts go to a host or are denied.
    - Since v2.1.302, `-p` runs start in Manual (`default`) mode when nothing else sets a mode.
    - **Sources:** [headless](https://code.claude.com/docs/en/headless), [CLI reference](https://code.claude.com/docs/en/cli-reference), [issue #111046](https://github.com/anthropics/claude-code/issues/111046). **Support:** direct. **Confidence:** high.
13. **Claim (inference):** Plan approval via `ExitPlanMode` most likely also flows through `canUseTool`. The SDK permissions page does not describe it. The ACP adapter has dedicated `exit-plan` handling and "exit-plan-approve/reject" test snapshots.
    - **Checked 2026-12-06:** Observed for a Session started in plan mode: approval arrived at `canUseTool` as `ExitPlanMode` with `{plan, planFilePath}`, `requiresUserInteraction: true` and no suggestions; allowing switched the mode to `default`, and denying with a message brought a revised plan. See [check, P13](claude-code-terminal-check.md#permissions-and-questions).
    - **Sources:** [permissions](https://code.claude.com/docs/en/agent-sdk/permissions), [claude-agent-acp repo](https://github.com/agentclientprotocol/claude-agent-acp). **Support:** inference. **Confidence:** medium.

### E. Model, effort and thinking

14. **Claim:** Setting the model, effort and thinking:
    - **Checked 2026-12-06:** `model`, `effort`, `setModel()`, `applyFlagSettings({effortLevel})` and `/model` or `/effort` as prompt text all worked, but no declared field reports the effort in force (`system/init.effort` was `null`) and unsupported effort values were dropped silently. `ModelInfo` also carried `resolvedModel`, `description`, `supportsThinkingOff` and `overflow`, and the list matched the terminal's Model picker. See [check, M1–M4](claude-code-terminal-check.md#model).
    - **At start:** `model`, `effort` (`low|medium|high|xhigh|max`), `thinking`, `fallbackModel`; CLI `--model`, `--effort`.
    - **Mid-session (TS):** `setModel()` and `applyFlagSettings({effortLevel, model, …})`. `applyFlagSettings` is TS-only. All of these need streaming input mode.
    - **Mid-session (Python):** `set_model()`; no documented effort setter.
    - **Mid-session (CLI `-p`):** `/model sonnet` and `/effort high` work as prompt text.
    - **Model list:** `supportedModels()` returns `ModelInfo` (`value`, `displayName`, `supportsEffort`, `supportedEffortLevels`, `supportsAdaptiveThinking`, `supportsFastMode`, `supportsAutoMode`). The same data appears in `initializationResult().models`.
    - There is no documented CLI-only command that lists models [interp].
    - **Sources:** [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [Python reference](https://code.claude.com/docs/en/agent-sdk/python), [headless](https://code.claude.com/docs/en/headless), [CLI reference](https://code.claude.com/docs/en/cli-reference). **Support:** direct. **Confidence:** high.

### F. Terminal features that are and aren't reachable

15. **Claim:** Reachable:
    - **Checked 2026-12-06:** Skills, commands, CLAUDE.md files, hooks, agents, plugins and the user's own MCP servers loaded with no options, but Claude Code's built-in servers `claude-in-chrome`, `claude-artifacts`, `computer-use` and `easel` never appeared, claude.ai connectors arrived seconds after start, and `supportedCommands()` is not the terminal's menu. See [check, L7, L8 and W4](claude-code-terminal-check.md#setup-and-login).
    - **Commands and skills:** user and project skills, custom commands, CLAUDE.md, rules, hooks, subagents and settings load from `~/.claude` and `.claude/` by default (`settingSources`). `/name` dispatches skills, custom commands and built-ins such as `/compact`, `/clear`, `/context`. `supportedCommands()` lists them.
    - **Hooks:** filesystem hooks plus in-process callback hooks.
    - **MCP:** servers from settings plus `mcpServers`; claude.ai connectors when logged in with claude.ai.
    - **Plugins:** loaded by local path; `reloadPlugins()`.
    - **Modes and background work:** plan mode, background tasks, Monitor and `/loop`.
    - **Checkpoints:** file checkpoints via `enableFileCheckpointing` plus `rewindFiles()`. Conversation rewind via `resumeSessionAt` or fork-at-message; the TS changelog also lists a `rewind_conversation` control request.
    - **Remote Control:** the changelog mentions "SDK-hosted Remote Control sessions".
    - **Sources:** [claude-code-features](https://code.claude.com/docs/en/agent-sdk/claude-code-features), [skills](https://code.claude.com/docs/en/agent-sdk/skills), [file checkpointing](https://code.claude.com/docs/en/agent-sdk/file-checkpointing), [TS changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md). **Support:** direct. **Confidence:** high.
16. **Claim:** Not reachable, or limited:
    - **Checked 2026-12-06:** Terminal-only built-ins came back at once marked `local_command_outcome: {kind: "unavailable_headless"}`, a skill provided by an MCP server was missing, and in a never-trusted folder the SDK route ran the folder's hook and started its `.mcp.json` server before the first prompt with no question. Bare mode, agent teams and `/plugin` were not tried. See [check, W5, L7 and P1](claude-code-terminal-check.md#writing-prompts).
    - **Terminal-only built-ins:** `/login` and other "Built-in commands that only run in the terminal interface" are unavailable in `-p`/SDK.
    - **Plugin and MCP management:** `/plugin` and `/mcp reconnect|enable|disable` are refused in SDK mode. The ACP adapter re-implements them through `claude plugin …` and SDK control calls. MCP-provided skills aren't supported in `-p`.
    - **Agent teams:** "Not directly configured via SDK options".
    - **Background sessions:** `--bg` background sessions can't combine with `-p`.
    - **File rewind:** `rewindFiles()` doesn't undo Bash edits, and subagent edits aren't tracked.
    - **Bare mode:** `--bare` skips hooks, skills, MCP and CLAUDE.md, never reads OAuth/keychain credentials, and "will become the default for `-p` in a future release". **DM Bench must not use bare mode if it relies on the subscription login.**
    - **Trust dialog:** without bare mode, `-p` runs a project's hooks and `.mcp.json` servers with **no workspace-trust dialog**, so the GUI must provide its own trust gate [interp].
    - **Sources:** [headless](https://code.claude.com/docs/en/headless), [claude-code-features](https://code.claude.com/docs/en/agent-sdk/claude-code-features), [claude-agent-acp README](https://github.com/agentclientprotocol/claude-agent-acp), [file checkpointing](https://code.claude.com/docs/en/agent-sdk/file-checkpointing). **Support:** direct. **Confidence:** high.

### G. Authentication and terms (decision-critical)

17. **Claim (technical):** All routes use whatever credential the spawned `claude` resolves.
    - **Checked 2026-12-06:** A dummy `ANTHROPIC_API_KEY` did override the subscription, even with `forceLoginMethod: "claudeai"` in the user settings, but not silently: `system/init.apiKeySource`, `accountInfo()` and a stderr warning named it before the first prompt, and the terminal asks first with "No (recommended)" preselected. Without a key the subscription was used, and every `result` carried `credential_expires_at`. See [check, L5 and L6](claude-code-terminal-check.md#setup-and-login).
    - Precedence order: cloud provider → `ANTHROPIC_AUTH_TOKEN` → `ANTHROPIC_API_KEY` (in `-p` always used when present) → `apiKeyHelper` → `CLAUDE_CODE_OAUTH_TOKEN` → the stored `/login` credential (macOS Keychain).
    - These env and helper sources "apply to the CLI and the surfaces that wrap it, including … the Agent SDK".
    - So a non-bare SDK or `-p` session started without an API key in its environment uses the user's existing Claude login. Bare mode does not.
    - Result messages carry `credential_expires_at` for the claude.ai sign-in (TS 0.3.318).
    - **Practical risk:** a stray `ANTHROPIC_API_KEY` in the GUI's environment silently overrides the subscription [interp].
    - **Sources:** [authentication](https://code.claude.com/docs/en/authentication), [headless](https://code.claude.com/docs/en/headless), [TS changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md). **Support:** direct. **Confidence:** high.
18. **Claim (terms, verbatim from the current [Legal & Compliance page](https://code.claude.com/docs/en/legal-and-compliance), which carries no date on the page):**
    > "**OAuth authentication** is intended exclusively for purchasers of Claude Free, Pro, Max, Ultra, Team, and Enterprise subscription plans and is designed to support ordinary use of Claude Code and other native Anthropic applications."

    > "**Developers** building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete through Anthropic's own flow."

    > "… Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code as described under *Can customers offer Claude Code in their products?* above."

    That section requires agreeing to the Commercial Terms and says:
    > "**The Claude Code binary must not be modified.** … customers may not remove, disable, or restrict any authentication method built into it"

    > "**Customers may not pay for, resell, or intermediate Claude usage on their end users' behalf.** Each end user must authenticate with their own Anthropic API key, Claude subscription plan credentials, or 3P inference provider credential".

    It also says "Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK." **Support:** direct evidence. I checked this text manually; `source_check` found the same passages but could not grade them automatically. **Confidence:** high.
19. **Claim (dating, from Wayback Machine snapshots of the same URL):**
    - **2026-02-19 to at least 2026-04-01:** the page said OAuth tokens "in any other product, tool, or service — including the Agent SDK — is not permitted and constitutes a violation of the Consumer Terms of Service".
    - **By 2026-05-19:** this had been replaced with the "native Anthropic applications" wording.
    - **Between 2026-08-16 and 2026-08-30:** the "Can customers offer Claude Code…" section and the "Nor does it prevent an end user from signing in to the unmodified Claude Code binary…" carve-out first appear.
    - **After 2026-10-04:** "Ultra" was added.
    - Exact change dates are unknown because Anthropic publishes no changelog for this page.
    - **Sources:** [snapshot 2026-02-19](https://web.archive.org/web/20260219142355/https://code.claude.com/docs/en/legal-and-compliance), [2026-04-01](https://web.archive.org/web/20260401180733/https://code.claude.com/docs/en/legal-and-compliance), [2026-05-19](https://web.archive.org/web/20260519134334/https://code.claude.com/docs/en/legal-and-compliance), [2026-08-16](https://web.archive.org/web/20260816100739/https://code.claude.com/docs/en/legal-and-compliance), [2026-08-30](https://web.archive.org/web/20260830094710/https://code.claude.com/docs/en/legal-and-compliance), [2026-10-04](https://web.archive.org/web/20261004084527/https://code.claude.com/docs/en/legal-and-compliance). **Support:** direct (archived primary text). **Confidence:** medium–high.
20. **Claim:** The SDK pages still carry, verbatim: "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK. Use the API key authentication methods described in the Quickstart instead." The SDK itself "is governed by Anthropic's Commercial Terms of Service".
    - Branding: "Claude Code" may not be used as the product name, and the UI must not mimic Claude Code.
    - **Sources:** [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview), [quickstart](https://code.claude.com/docs/en/agent-sdk/quickstart). **Support:** direct. **Confidence:** high.
21. **Claim:** The Consumer Terms (effective **Oct 8, 2025**, the version currently live) §3(7) prohibit: "Except when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it, to access the Services through automated or non-human means, whether through a bot, script, or otherwise."
    - The fetched version is the EEA/Switzerland variant (contracting party Anthropic Ireland), which applies to a user in Germany.
    - **Sources:** [Consumer Terms](https://www.anthropic.com/legal/consumer-terms). **Support:** direct. **Confidence:** high.
22. **Researcher inference on DM Bench:**
    - **Checked 2026-12-06:** On the Mac used for the check, "the user's installed `claude`" was two installs, 2.1.337 on the terminal's path and a leftover 2.1.222 that `/status` flags, and the SDK ran either one without a version check. See [check, L1](claude-code-terminal-check.md#setup-and-login).
    - DM Bench spawns the user's own unmodified `claude`, relies on a login done through Claude Code's own `/login` flow, and never reads or forwards tokens. That matches the Aug-2026 carve-out more closely than the "offer claude.ai login" prohibition.
    - A human driving each turn from a GUI is arguably not "automated or non-human" access.
    - Two things still blur this:
      - The SDK pages' unconditional "unless previously approved" note.
      - Whether the SDK's *bundled* binary counts as "the unmodified Claude Code binary". It is published by Anthropic, but packaged inside an npm module.
    - Spawning the user's installed `claude` (`pathToClaudeCodeExecutable`) is the more defensible choice.
    - Remote Control "API keys are not supported" (subscription only), which matters for the phone milestone.
    - **Sources:** [Remote Control](https://code.claude.com/docs/en/remote-control) plus the items above. **Support:** inference. **Confidence:** medium.

### H. Concurrency and process model

23. **Claim:** "One agent session maps to one subprocess. Running N concurrent sessions takes N subprocesses, each with its own process tree and transcript file."
    - **Checked 2026-12-06:** Each `query()` ran exactly one `claude` process, which stayed alive between turns, ran subagents inside itself, started its own copies of the user's MCP servers and used about 0.3 GB in short Sessions; long Sessions, `startup()` and `prewarm()` were not tried. See [check, S9–S11](claude-code-terminal-check.md#sessions).
    - One host can run many sessions, each with its own `cwd`.
    - Suggested starting point: "1 GiB RAM, 5 GiB disk, and 1 CPU per agent". Memory grows with session length.
    - TS `startup()` and `prewarm()` pre-spawn processes; a spare uses about 230–260 MB.
    - Subagents run inside the session process; a cap of 20 applies by default (TS changelog 0.3.217).
    - Remote Control server mode can host many sessions from one process (`--capacity`, default 32), but that is Anthropic's client surface.
    - **Sources:** [hosting](https://code.claude.com/docs/en/agent-sdk/hosting), [TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [TS changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md), [Remote Control](https://code.claude.com/docs/en/remote-control). **Support:** direct. **Confidence:** high.

---

## Comparison table

| | Agent SDK (TS) | Agent SDK (Python) | CLI `-p` stream-json | ACP (`claude-agent-acp`) |
|---|---|---|---|---|
| Maintainer | Anthropic | Anthropic | Anthropic | Zed Industries (wraps TS SDK) |
| Process model | 1 `claude` subprocess/session | same | same (you spawn it) | adapter process → TS SDK → 1 `claude`/session |
| Interrupt / resume / fork | yes / yes / yes (+ fork-at-message, truncating resume) | yes / yes / yes (+ `resume_session_at`) | SIGINT or undocumented control msg / `--resume` / `--fork-session` | `session/cancel` / `session/resume` / `session/fork` (v2 preview) |
| Event stream | full typed union, token deltas | most types, token deltas | same JSON, documented output side | mapped to ACP updates (loses some detail [inference]) |
| Permissions + questions | `canUseTool` (documented) | `can_use_tool` (documented) | MCP prompt tool (documented); stdio control (undocumented) | ACP `request_permission` |
| Model/effort mid-session, model list | `setModel`, `applyFlagSettings`, `supportedModels()` | `set_model`; list via server info | `/model`, `/effort` as prompts; no documented list | ACP config options |
| Checkpoints | `rewindFiles`, fork-at-message | `rewind_files` | none documented | adapter `session-rewind` |
| Uses existing Claude login | yes unless an API key is in env / bare mode | same | same | same; also offers its own `claude auth login` |
| Stability | very high churn, versioned changelog | lags CLI by about 20 versions | control protocol unsupported as a public API | ACP v2 "not frozen" |

---

## Contradictions

- **SDK docs vs Legal page:**
  - [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview) and [quickstart](https://code.claude.com/docs/en/agent-sdk/quickstart) say third parties may not "offer claude.ai login … including agents built on the Claude Agent SDK" without approval.
  - [Legal & Compliance](https://code.claude.com/docs/en/legal-and-compliance) adds that the restriction does not prevent "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
  - These can be read consistently (the app must not *offer or intermediate* the login, while the user signing in to Claude Code is fine), but Anthropic does not reconcile them explicitly.
- **Earlier wording vs current wording:** the Feb–Apr 2026 Legal page called subscription OAuth use in the Agent SDK a ToS violation. The current page no longer says so. Secondary coverage (The Register 2026-02-20, Gigazine 2026-02-20) reflects the February wording. Treat any blog or article older than about Sept 2026 as stale.
- **Python vs TS feature parity:** several controls are TS-only: `applyFlagSettings`, `persistSession:false`, option previews, `suppressAlwaysAllowRule`, extra hook events. ([TS reference](https://code.claude.com/docs/en/agent-sdk/typescript), [sessions](https://code.claude.com/docs/en/agent-sdk/sessions))

## Missing evidence / open questions

1. **Whether DM Bench's specific design is permitted.** A desktop GUI that spawns the user's own `claude` (or the SDK-bundled one) with the user's existing subscription login is not addressed in so many words, nor is it explicitly approved. Only Anthropic can settle this; the docs point to "contact sales".
2. **Whether the SDK's bundled binary counts as "the unmodified Claude Code binary"** under the Legal page.
3. **Exact dates of the Legal-page changes.** Only Wayback bounds are known.
4. **The stdio control protocol** (`initialize`, `can_use_tool`, `interrupt`, `set_model`, `rewind_conversation`, …) has no public spec or stability promise. Issue #111046 is open with no Anthropic reply.
5. **How an SDK host turns on "SDK-hosted Remote Control sessions".** It appears in changelogs, but I found no host-facing option in the TS reference. This is relevant to the phone milestone.
6. **Whether `ExitPlanMode` approval always reaches `canUseTool`.** This is inference only (finding 13).
   - **Checked 2026-12-06:** Settled for a Session started in plan mode: plan approval reached `canUseTool` as a request for `ExitPlanMode`; plan mode entered by Claude itself was not tried. See [check, P13](claude-code-terminal-check.md#permissions-and-questions).
7. **Whether Consumer Terms §3(7)** ("automated or non-human means") is read by Anthropic as covering a human-driven GUI front end. No guidance found.
8. **How much terminal-UI detail is lost in ACP mapping versus raw SDK messages.** Not measured.

## Sources

**Kept:**
- Agent SDK overview (https://code.claude.com/docs/en/agent-sdk/overview): route definition, SDK auth note, terms, branding.
- Run Claude Code programmatically (https://code.claude.com/docs/en/headless): `-p`, stream-json, bare mode, signals, `-p` command support.
- CLI reference (https://code.claude.com/docs/en/cli-reference): flags.
- Work with sessions (https://code.claude.com/docs/en/agent-sdk/sessions) and Manage sessions (https://code.claude.com/docs/en/sessions): resume/fork and storage.
- Stream responses (https://code.claude.com/docs/en/agent-sdk/streaming-output): delta semantics and subagent limits.
- Handle approvals and user input (https://code.claude.com/docs/en/agent-sdk/user-input) and Permissions (https://code.claude.com/docs/en/agent-sdk/permissions).
- TS reference (https://code.claude.com/docs/en/agent-sdk/typescript) and Python reference (https://code.claude.com/docs/en/agent-sdk/python): `Query` methods, message union, `ModelInfo`, thinking display.
- Claude Code features in SDK (https://code.claude.com/docs/en/agent-sdk/claude-code-features), Skills/commands (https://code.claude.com/docs/en/agent-sdk/skills), File checkpointing (https://code.claude.com/docs/en/agent-sdk/file-checkpointing).
- Hosting (https://code.claude.com/docs/en/agent-sdk/hosting): process model and concurrency.
- Authentication (https://code.claude.com/docs/en/authentication): credential precedence and Keychain.
- Legal and compliance (https://code.claude.com/docs/en/legal-and-compliance) and its Wayback snapshots: governing wording.
- Consumer Terms (https://www.anthropic.com/legal/consumer-terms): §3(7), effective Oct 8, 2025.
- Remote Control (https://code.claude.com/docs/en/remote-control): subscription-only, limitations.
- MCP (https://code.claude.com/docs/en/mcp): `claude mcp serve` exposes tools only.
- TS SDK CHANGELOG (https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md) and Python SDK CHANGELOG (https://github.com/anthropics/claude-agent-sdk-python/blob/main/CHANGELOG.md): currency and recent changes.
- claude-agent-acp (https://github.com/agentclientprotocol/claude-agent-acp): the ACP route (third-party primary source).
- Issue #111046 (https://github.com/anthropics/claude-code/issues/111046): evidence that the stdio control protocol is undocumented.

**Rejected or deprioritized:**
- The Register, Gigazine, WinBuzzer, Engineer's Codex, Yep Anywhere (Feb 2026): secondary coverage, superseded by later page edits.
- Community blogs such as bringyoursubs, fluf.bot and autonomee: not primary.
- Clawdipedia "Control Protocol" and DeepWiki: unofficial.
- Community ACP forks (Xuanwo, Ed4ward): not maintained by Anthropic or Zed.

## Next steps

1. Email Anthropic (sales or partner contact, as the Legal page directs) describing DM Bench's exact auth design. Get a written yes or no before committing to the subscription-login path.
2. Spike the TS SDK with `pathToClaudeCodeExecutable` set to the user's installed `claude`, non-bare mode, `ANTHROPIC_API_KEY` stripped from env, and `includePartialMessages` + `forwardSubagentText` + `thinking.display:"summarized"`. Record which terminal-UI elements have no event.
   - **Checked 2026-12-06:** Done on 6 December 2026 in this setup, against Claude Code 2.1.337 and SDK 0.3.337, with `forwardSubagentText` and `thinking.display: "summarized"` each tried in runs of their own. See [`claude-code-terminal-check.md`](claude-code-terminal-check.md), especially [what the terminal offers beyond the spec](claude-code-terminal-check.md#what-the-terminal-offers-beyond-the-spec).
3. Write an ADR choosing the TS SDK over raw stream-json, given that the stdio control protocol is undocumented.
