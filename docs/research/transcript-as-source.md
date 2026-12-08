# Claude Code's transcript as the only store of a conversation: what the installed tools do

Investigator report, 8 Dec 2026. Installed: Claude Code **2.1.339**, `@anthropic-ai/claude-agent-sdk` **0.3.337**, Node 26.11.1, codex-cli 0.174.0, pi 1.8.0, agy 1.5.26.
Scratch: `stack/transcript-scratch/` (scripts, recorded streams, reader output). Model for the runs: Haiku 5.5 (`model: 'haiku'`), `permissionMode: 'default'`, subscription login. Two scratch Sessions cost $0.028 and $0.009.
Labels: **Observed** = I ran it; **Read** = source, bundle strings or docs; **Inferred** = my conclusion.

## Summary

| Question | What I established | How |
|---|---|---|
| 1a. Same `uuid` in stream and reader? | Yes. Every `user`/`assistant` stream message had a reader counterpart with the same `uuid`. Right after each `result`, nothing was missing. A prompt `uuid` the caller supplies is kept. | Observed |
| 1b. Same shape? | Envelope differs. The reader returns only `type, uuid, session_id, message, parent_tool_use_id, parent_agent_id, timestamp` plus a few flags. Its `message` equals the transcript's. Stream `assistant.message` has `stop_reason: null` and the usage from the start of the response, which the transcript later finalises. | Observed |
| 1c. Stream-only content | `system/init`, `status`, `thinking_tokens`, `hook_*`, `task_*`, `commands_changed`, `rate_limit_event`, `result` (per-turn usage, cost, duration, error subtype), `stream_event` deltas. Also `tool_use_result` (structured tool output, such as the Edit patch) and the full permission decision. | Observed |
| 1d. Transcript-only content | The user's prompts, which are not echoed in the stream. Also stop-hook summaries, the `/compact` command rows, AI title, cumulative `cost-state`, API request records, attachments and system reminders (56 % of the bytes), `isAbortedMidStream`, `thinkingDurationMs` and `permissionDecision.grantScope`. The reader passes on only part of this. | Observed |
| 1e. Subagent steps | Readable afterwards with `listSubagents()` + `getSubagentMessages()`, all 5 steps, same `uuid`s, linked by `parent_tool_use_id`. | Observed |
| 1f. After `/compact` | **The reader no longer returns anything from before the compaction** (9 messages instead of about 30). The lines stay in the file. The boundary is a `system` row with **no subtype and no content**, followed by a user message flagged `isCompactSummary`. | Observed + Read |
| 1g. Paging | `limit` and `offset` work. No cursor. The whole file is parsed on every call, and slicing happens at the end (same time with `limit:10`). | Observed + Read |
| 2. Speed / memory | 79 MB file: 743 messages in about 220 ms, peak RSS about 530 MB. 9.3 MB file: 1,408 messages in 75 ms, 125 MB. `listSessions` for 64 Sessions: about 16 ms. | Observed |
| 3. Clean-up | A background sweep after a session starts, at most once per session. It deletes the transcript, the sidecar folder with its subagents, `file-history/<session>/` and more once their age passes `cleanupPeriodDays`. Minimum 1, `0` is rejected, and there is no "never". The only per-Session exemption is for Desktop/Cowork-origin transcripts. Archive and rename give none. On this Mac the setting is unset (30), and the oldest transcript is 30.3 days old by modification time. | Read; Mac state Observed |
| 4. Other Harnesses | codex: JSONL "rollouts" and SQLite, with a paginated reader in its app-server protocol. pi: documented JSONL tree with a `SessionManager` API. agy: one SQLite database per conversation. None showed an automatic age-based deletion. | Observed (folders, help) + Read |

## 1. Completeness (one SDK Session, streaming input)

**Run 1** (`run-session.mjs` → `stream.jsonl`, 538 lines; Session `c2fef052…`; 828 KB transcript). The nine prompts produced: markdown text; Bash `seq 1 4000` (tool result of 22,893 characters); Write followed by Edit, both allowed through `canUseTool`; Read of a 16×16 PNG (a base64 `image` block in the tool result, in stream and transcript alike); an Agent subagent running Bash; Bash `touch denied-marker.txt`, denied through `canUseTool`; a counting answer stopped by `interrupt()` 2.5 s after its first text delta; `/compact`; one more turn. Thinking was requested with `{type:'enabled', budgetTokens:2000, display:'summarized'}` and arrived in 4 assistant messages. **Run 2** (`run-session2.mjs` → `stream2.jsonl`, Session `0f70f3ec…`) had four turns without compaction. It polled `getSessionMessages()` every 150 ms and read the Session back after each `result`. Comparison: `compare.mjs` and inline `node -e` checks.

**Same uuid.** *Observed.*
- Run 2: after every `result`, `streamMissingInReader` was `[]` (4 of 4 turns). The reader showed each stream message 15–361 ms after it arrived in the stream (median about 160 ms).
- Run 1: all 20 `assistant` and 11 `user` stream messages are in the transcript file under the same `uuid`. The reader returns only those after the compaction (1f).
- The SDK does not echo the user's prompts into the stream. With `uuid` set on the `SDKUserMessage`, the transcript and the reader carried that uuid (4 of 4). Stream assistant messages also carry `user_message_uuid(s)`.

**Shape differences, stream vs reader.** *Observed; reader construction Read in `sdk.mjs`, function `N_` (about offset 785,600).*
- Fields on both: `type, uuid, session_id, message, parent_tool_use_id, timestamp`.
- Reader only: `parent_agent_id`, and the flags `is_meta`, `isCompactSummary`, `isCompletedLocalCommand`, `isQueuedCommand`, `interruptedByShutdown`, `toolDenialUnanswered`. `tool_result_meta` appears only for non-executions: the denial showed `{non_execution_kind:"permission-rule"}` without the decision.
- Stream only, on `assistant`: `request_id`, `wire_tool_inputs`, `thinking_duration_ms`, `thinking_display`, `user_message_uuid(s)`, `aborted`, and `agent_id`/`subagent_type`/`task_description` for subagent messages.
- Stream only, on `user`: `tool_use_result` and `tool_result_meta[].permission_decision` (for example `{decision:"accept", source:"user_temporary"}` or `{decision:"reject", source:"user_reject"}`). `tool_use_result` is the structured result: Bash `stdout/stderr/interrupted`, Edit `filePath/oldString/newString/originalFile/structuredPatch`, the image's `dimensions`, and for Agent `agentId/usage/totalDurationMs/toolStats`.
- `message` itself: for `user` messages, stream and reader were byte-identical (tool results, the image and the 22 KB output included), with one exception: the subagent's first prompt was a `[{type:"text"}]` array in the stream and a plain string in the reader. For `assistant` messages, 18 of 20 differed. The stream had `stop_reason: null` and `usage.output_tokens: 1`. The transcript and the reader had the final `stop_reason` (`end_turn`/`tool_use`) and the full usage, with `output_tokens`, `iterations` and `server_tool_use`. The 2 that matched were the interrupted ones, which have `stop_reason: null` in both.
- Reader `message` equals the transcript's `message` in 15 of 15 cases.
- The raw transcript line carries more than the reader passes on: `parentUuid`, `isSidechain`, `toolUseResult`, `permissionDecision` (with `grantScope:"once"`), `toolDenialKind`, `isAbortedMidStream`, `interruptedByCancel`, `thinkingDurationMs`, `requestedModel`, `effort`, `cwd`, `gitBranch`, `version`.

**Only in the stream.** *Observed counts, run 1:* `system/init` 9 (one per turn), `status` 16, `thinking_tokens` 48, `hook_started/response` 6/6, `commands_changed` 3, `task_started/progress/updated/notification` 1 each, `rate_limit_event` 1, `result` 9 (8 `success`, 1 `error_during_execution` for the interrupt; each with per-turn usage and cumulative `total_cost_usd`), and 387 `stream_event`. None of these has a counterpart in the transcript. The permission decision appears only in the stream's `tool_result_meta`; the raw transcript keeps it as `permissionDecision`, which the reader drops. `canUseTool` was called 3 times (Write, Edit, denied Bash). `seq` and Read never reached `canUseTool`, because the user's rules allowed them (`source:"config"`).

**Only in the transcript.** *Observed:*
- The prompts.
- `system/stop_hook_summary` after each turn.
- A meta `<local-command-caveat>` row and `<command-name>/compact</command-name>`.
- The entry types `ai-title` (12), `cost-state` (1, cumulative cost, durations, lines added/removed, per-model tokens), `api-request`/`-shape`/`-blob`/`-route` (46 lines, 214 KB), `attachment` (71 lines, 462 KB: hook output, skill and agent listings, MCP instructions, prompt snapshots, date, environment), `queue-operation`, `last-prompt`, `tools-used`, `session-owner`.
- The conversation entries (`user`/`assistant`/`system`) were 137 KB of the 828 KB file.
- An `/compact` writes `subagents/model-calls/calls.jsonl.record` in the sidecar folder.
- No `file-history/<session>` folder was written for either SDK Session, although files were edited.

**Interrupt.** *Observed.* The partial answer arrived as `assistant` with `aborted: true` and 2,514 characters of text, followed by `user` "[Request interrupted by user]" and `result/error_during_execution`. The transcript has the same text with `isAbortedMidStream: true` and `interruptedByCancel: true`.

**Subagent.** *Observed.* `listSubagents(id, {dir})` → `["aef2f0eaafa6ee49a"]`. `getSubagentMessages()` returned 5 messages (prompt, `tool_use` Bash, `tool_result`, thinking, text), the same 5 `uuid`s the stream forwarded. All have `parent_tool_use_id` = the Agent `tool_use` id and `parent_agent_id: null`. The file is `<session>/subagents/agent-<id>.jsonl`, with `agent-<id>.meta.json` (`agentType`, `toolUseId`, `model`, `finished`). The main reader leaves subagent rows out (`isSidechain`). The link from the main conversation is the Agent tool result's `tool_use_result.agentId`, which is stream-only, or the meta file.

**`/compact`.** *Observed and Read.*
- After compaction, `getSessionMessages()` returned 9 messages: the compact summary (`isCompactSummary`, `is_meta`), the 3 messages Claude Code kept (the interrupted turn), the `/compact` rows, and the last turn. With `includeSystemMessages: true` it returned 10.
- The extra row is the boundary: `{type:"system", uuid, session_id, parent_tool_use_id:null, parent_agent_id:null, timestamp}`, with no `subtype`, no content and no `compactMetadata`. Stop-hook summaries look exactly the same in the reader (run 2), so the boundary can be told apart only by the summary that follows it.
- The turns before it (prompts 1–6, about 30 messages, including the image, the edit and the subagent call) are still in the file, but the reader does not return them. In the file the boundary has `parentUuid: null` and `logicalParentUuid` → the previous leaf, plus `compactMetadata.preservedSegment`. The reader walks `parentUuid` back from the leaf.
- The stream sent `system/compact_boundary` with `compact_metadata` (`trigger`, `preTokens` 45,427 → `postTokens` 13,285, `preservedSegment`).
- *Read:* for files above **5 MB** (`w$=5242880`, `sdk.mjs` about offset 719,700), the reader does not even read the bytes before the last boundary (`postBoundaryBuf`), unless `CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP` is set.
- No declared option returns pre-compaction messages. Undeclared options `includeCommandRows` and `includeFiredPrompts` exist in `wG()` (about offset 790,000) and were not tried.
- None of the user's own transcripts contains a `compact_boundary` (0 of 132), so this was observed only on the scratch Session.

**Paging.** *Read* `sdk.d.ts:994–1018`: `GetSessionMessagesOptions = {dir, limit, offset, includeSystemMessages, sessionStore(@alpha)}`; the same for subagents, minus `includeSystemMessages`. *Observed:*
- `limit:3` → 3; `offset:3, limit:3` → the next 3; `offset:10000` → 0. `limit:0` and `offset:-2` → all 9.
- Subagent `limit:1, offset:1` → the 2nd message.
- There is no cursor. `Mk()` slices the finished array (`sdk.mjs` about offset 787,800), and on the 79 MB file `limit:10` took as long as the full read (218 vs 219 ms).
- `listSessions` also takes `limit/offset`.

**One code path for both inputs?** *Inferred from the above.* Possible on the common envelope `{type, uuid, session_id, message, parent_tool_use_id, timestamp}`, keyed by `uuid`, if the renderer normalises six things:
- Take `assistant.message.stop_reason/usage` from the transcript version, or ignore them; usage comes from `result`.
- Accept a user `content` as string or array.
- Treat `tool_use_result` and the permission decision as optional: they are missing on transcript rows, so the Edit diff must be derivable from the `tool_use` input.
- Give the reader's empty `system` rows meaning by their neighbours (`isCompactSummary`).
- Add the user prompts, which only the transcript (or the Bench's own send) has.
- Ignore stream-only kinds when rebuilding from the transcript.

## 2. Speed and memory on the user's real transcripts (read-only)

`time-read.mjs` calls `getSessionMessages(id)` once (no `dir`, so all project folders are searched) and prints counts only. Each call ran in a fresh `node` under `/usr/bin/time -l`. Wall time is the call alone, without Node start-up and import. *Observed.* None of these files contains a compaction.

| File size | Lines | Messages returned | Wall ms (3 runs) | Peak RSS MB (3 runs) | JSON returned | `limit:10` |
|---|---|---|---|---|---|---|
| 78.7 MB | 2,191 | 743 | 220 / 219 / 217 | 526 / 539 / 518 | 34.8 MB | 218 ms, 417 MB |
| 60.2 MB | 1,237 | 421 | 137 / 138 / 138 | 380 / 380 / 380 | 24.5 MB | 139 ms, 287 MB |
| 44.9 MB | 1,773 | 589 | 111 / 111 / 111 | 312 / 312 / 318 | 19.9 MB | 109 ms, 238 MB |
| 9.3 MB | 4,312 | 1,408 | 74 / 75 / 75 | 125 / 125 / 125 | 2.9 MB | 74 ms, 115 MB |

The three largest files are 79, 60 and 45 MB (the brief expected 79, 45 and about 9); I measured those three plus one at 9.3 MB. Total under `~/.claude/projects/`: 670 MB, 132 top-level transcripts in 21 folders. `listSessions()` across all folders: 126 Sessions in 43 ms. For the folder with the most Sessions: `listSessions({dir})` returned 64 Sessions in 15–16 ms, `limit:5` in 8 ms, and peak RSS was 95–99 MB. Fields per Session: `sessionId, summary, lastModified, fileSize, firstPrompt, gitBranch, cwd, createdAt` on all 64, `customTitle` on 58, `tag` and `archived` on none. There is no message count and no cost.

## 3. The clean-up (read only; no experiment)

- **Allowed values.** *Read:* `sdk.d.ts:7836` "default: 30. Minimum 1. Use a large value for long retention; use --no-session-persistence to disable transcript writes". The binary's message reads "cleanupPeriodDays must be at least 1 … (e.g. 3650 for ~10 years) … 0 is rejected because it previously silently disabled all transcript writes". Docs, `settings-reference#cleanupperioddays`: "whole number, minimum 1", "Setting 0 fails validation". **There is no "never"; only a large number.**
- **When it runs.** *Read:* `code.claude.com/docs/en/settings-reference` says "Claude Code runs the deletion as a background sweep after a session starts … without showing a message". `monitoring-usage#retention-sweep-event` adds "at most once per session". If a sweep ran on the machine in the last 24 h, the next one waits at least 10 min, so short sessions do not sweep. The sweep is skipped with `claude -p --bare`. It is paused when the settings cannot be read safely, for example `user_source_disabled` when the SDK's `settingSources` excludes user settings and no source sets the key. The binary has a sentinel `~/.claude/.last-cleanup`; on this Mac it holds an ISO time from this morning.
- **Inferred:** an SDK-started Session is a session in this sense, so a Bench that drives Claude Code also triggers the sweep. This was not observed.
- **What it deletes.** *Read* (`docs/en/claude-directory#cleaned-up-automatically`):
  - `projects/<project>/<session>.jsonl` and the `.orphaned-*`/`.superseded-*` copies.
  - `<session>/subagents/`, "removed with the parent session transcript when it ages out". Issues #47717 and #58154 reported this was once not done; both are closed.
  - `<session>/tool-results/`, `<session>/mcp-tasks/`, `file-history/<session>/`.
  - `plans/`, `debug/`, `paste-cache/`, `session-env/`, `tasks/`, `shell-snapshots/`, `backups/` and more.
  - The OTel event counts `transcripts_deleted` and `session_files_deleted` ("transcripts plus per-session companion files such as sidecars").
- **How age is measured.** The docs say "older than", plus "a session you haven't used for longer than the retention period". *Observed* on this Mac: the oldest top-level transcript was last modified 29 days 23 h 24 min before the last sweep, and survived. *Inferred:* this fits an age counted from the last write (mtime), with resumed Sessions starting again from zero.
- **Exemptions.** *Read:* the only per-Session exemption is for transcripts "you started or most recently continued in Claude Desktop or Cowork". They are kept at any age, or for `desktopSessionCleanupPeriodDays` if set, and are not exempt when managed settings set `cleanupPeriodDays` or HIPAA applies.
  - `archiveSession()` only writes "a mark … in a file beside the local transcript" (`sdk.d.ts:143–153`). No document names archive as an exemption. The `desktopSessionCleanupPeriodDays` text mentions an "archive grace" with a "release marker" for the Desktop rule only.
  - Rename, tag and pin give no exemption ("Pinned sessions are not exempt" appears in the Desktop retention text in the binary).
  - Auto memory under `projects/<project>/memory/` is not swept.
- **The logic itself** is compiled Bun bytecode in the 307 MB binary. Only its strings are readable: `tengu_retention_sweep`, `transcriptsExemptedDesktop`, `filesPastCutoff`, and the skip messages. The exact deletion rule (mtime vs last entry, per-file vs per-Session) was therefore not read from code.
- **This Mac.** *Observed:*
  - `~/.claude/settings.json` sets neither `cleanupPeriodDays` nor `desktopSessionCleanupPeriodDays`, so the default of 30 applies. Project and managed settings were not checked.
  - Oldest top-level transcript: 30.3 days by mtime. Oldest subagent transcript: 30.3 days. Oldest `file-history` folder: 28.3 days.

## 4. The other Harnesses (read-only: folders, `--help`, docs; no Session run)

- **codex 0.174.0.** *Observed:*
  - One JSONL "rollout" per Session at `~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<uuid>.jsonl` (1,683 files), plus `archived_sessions/` (999 files), `session_index.jsonl` and SQLite stores (`thread_history_1.sqlite`, `state_5.sqlite`).
  - Each line is `{type, timestamp, ordinal, payload}`, with types `session_meta`, `event_msg`, `response_item`.
  - The oldest rollout is 332 days old, so no 30-day sweep.
  - CLI: `resume`, `fork`, `archive`, `unarchive`, `delete`, `migrate-rollouts` ("to paginated thread history").
  - *Read*, schema from `codex app-server generate-json-schema` (deleted afterwards): `thread/read {threadId, includeTurns}`, where "full-history hydration is deprecated for paginated threads; prefer … `thread/turns/list`". `thread/turns/list {threadId, cursor, limit, sortDirection, itemsView}`, plus `thread/items/list`, `thread/list`, `thread/archive`, `thread/delete`. A reader with a cursor exists.
  - I found no retention rule.
- **pi 1.8.0.** *Observed:* `~/.pi/agent/sessions/--<path>--/<timestamp>_<id>.jsonl` (3,170 files, 322 folders). Lines `session`, `model_change`, `thinking_level_change`, `message` …, linked by `id/parentId`. The oldest is 241 days old. *Read:*
  - `docs/session-format.md` documents the format: a tree, versions 1–3, migrated automatically on load.
  - `docs/sdk.md` documents a `SessionManager` API.
  - `docs/sessions.md`: compaction "does not delete the original session entries".
  - Deletion only by hand (`/resume` Ctrl+D, or deleting the file). `--no-session` makes a Session ephemeral. No automatic retention is documented.
- **agy 1.5.26.** *Observed:*
  - One SQLite database per conversation, `~/.gemini/antigravity-cli/conversations/<uuid>.db` (+ WAL).
  - Tables `steps` (with `blob` metadata), `trajectory_meta`, `gen_metadata`, `executor_metadata`, `parent_references`, `trajectory_metadata_blob`, `battle_mode_infos`; schema read with `sqlite3 -readonly`. The oldest is 17 days old.
  - CLI `agy conversations list | clean --older-than … | compact` (manual), `--conversation <id>` to resume, `acp` server.
  - *Read:* the built-in skill `builtin/skills/conversations/SKILL.md` documents a local `ConversationService` (`ListConversations` with `nextPageToken`, `GetConversation` = "metadata, user annotations, and current run state", `DeleteConversation`). I found no documented reader for the steps' content and no automatic retention. Whether ACP `session/load` replays history was not checked.

## What this means for a Bench that renders from the transcript

*Inferred from the observations above; no recommendation on the decision.*

**What works.**
- `uuid` is a stable shared key between stream and transcript, also for prompts the Bench sends with its own `uuid`.
- The reader catches up within about 0.4 s, and right after `result` it is complete.
- It returns the turns the stream never carried (S7 of the earlier check), the final `assistant` versions and subagent steps.
- It is fast: under 0.25 s even for the 79 MB file.
- `listSessions` is cheap enough for a sidebar.

**What would be missing if the transcript were the only store.**
- Everything before a `/compact` or an auto-compaction, through the SDK reader. Rendering it would mean parsing Claude Code's undocumented JSONL format directly. That format is internal and changes between versions (`docs/en/claude-directory` calls it internal).
- Per-turn `result` data: per-turn cost, duration and error subtype. Only a cumulative `cost-state` line remains in the file.
- `tool_use_result` (Edit `structuredPatch`, Bash `stdout/stderr` separation, image dimensions), and the accept side of permission decisions.
- The `init` metadata and task/progress messages.
- A typed compaction boundary in the reader output.
- Above all, the whole conversation after `cleanupPeriodDays` (30 days without a write, by default). There is no "never" and no per-Session exemption the Bench could set. Archive, rename and tag do not protect a Session.

**What the Bench must store in any case.**
- Its Session record and the mapping to Claude Code's session id.
- The prompts it sent, with their `uuid`.
- Pending and answered permission requests.
- Per-turn `result` usage, if per-turn usage is shown.
- Anything it wants to survive the sweep, a manual `claude purge`, or a `deleteSession()`.

**Risks I saw.**
- (1) Silent loss at 30 days, also triggered by the Bench's own SDK Sessions. The age counts from the last write, so Sessions left untouched for 30 days vanish without a message.
- (2) Compaction hides earlier turns from the reader, and above 5 MB the reader skips those bytes.
- (3) Paging is cosmetic: every call parses the whole file, using up to about 0.5 GB of RSS for a 79 MB file. Polling during a turn re-reads the whole file each time.
- (4) Shape drift: the reader drops fields the stream has, and its `system` rows are empty.
- (5) The transcript holds API request records and system prompts. Only 17 % of the bytes are conversation, so its size says little about the conversation.
- (6) One Session run in two places forks the transcript (S8 of the earlier check). The reader then returns only one branch.
- (7) Each Harness needs its own reader: SDK reader (Claude Code), paginated app-server API (codex), documented JSONL and `SessionManager` (pi), SQLite blobs without a documented content reader (agy).

## Not established

- The sweep's exact code path. The logic is bytecode, so docs and strings only. Whether it uses mtime or the last entry's time was inferred from one survivor, not proven. Whether an SDK Session triggers it was not observed. Whether `archived` has any effect was not observed.
- Reader behaviour on a real file over 5 MB with a compaction: none of the user's transcripts has one, and I built no synthetic file.
- The undeclared reader options `includeCommandRows` and `includeFiredPrompts`.
- Auto-compaction, as opposed to `/compact`. The `resumeSessionAt`/`forkSession` route to pre-compaction content.
- The codex and agy retention code. agy's step blob format. ACP `session/load` in agy.

## Left on the machine

- `stack/transcript-scratch/`: `proj/` (`README.txt`, `pixel.png`, `notes.md` now "gamma"; no `denied-marker.txt`, because the denial held), scripts `run-session.mjs`, `run-session2.mjs`, `read-session.mjs`, `compare.mjs`, `time-read.mjs`, `time-list.mjs`, recordings `stream.jsonl`, `stream2.jsonl`, `reader.json`, and the docs copies `doc-claude-directory.md`, `doc-settings-reference.md`, `doc-monitoring.md`.
- Also there: `transcript-copy.jsonl` and `subagent-copy.jsonl`, copies of the scratch transcripts. They contain account identifiers (an email and organisation ids from Claude Code's own records) and **must not be published**.
- Claude Code's own records of the two scratch Sessions:
  - `~/.claude/projects/-Users-…-dm-bench-check-stack-transcript-scratch-proj/` with `c2fef052-664b-4116-a5bb-8a91bbf79cb1.jsonl` (828 KB) plus a sidecar folder holding `subagents/agent-aef2f0eaafa6ee49a.{jsonl,meta.json}` and `subagents/model-calls/calls.jsonl.record`, and `0f70f3ec-1a78-4b3a-9373-acfc24057833.jsonl` (452 KB).
  - `~/.claude/session-env/c2fef052…` and `~/.claude/session-env/0f70f3ec…`.
  - Both Sessions appear in `listSessions()` (titled "Markdown formatting test" and one more AI title).
  - No `file-history` entries and no `history.jsonl` lines for them were found. `~/.claude.json` has no entry for the scratch folder.
- No running processes: no `claude --output-format` process remained. The temporary files `/tmp/tsizes.txt` and `/tmp/cc-strings.txt` are deleted. The codex schema output is deleted.
- Unchanged: settings files, the repo, and the user's transcripts. The real transcripts were only read; `sqlite3 -readonly` was used on one agy database.
