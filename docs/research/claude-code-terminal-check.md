# Check: Claude Code in the terminal and through the TypeScript Agent SDK

This file records what Claude Code did when the Milestone 1 spec was run against it on 6 December 2026. It is written for whoever builds a ticket on these facts and has not seen the runs. [`driving-claude-code.md`](driving-claude-code.md) was written from documentation; where the two files differ, this one holds.

## Scope and currency

- **What was run.** Every user story and implementation decision of the Milestone 1 spec ([issue 1](https://github.com/DanielMulec/dm_bench/issues/1)) that concerns Claude Code, plus an inventory of what the terminal offers: its built-in commands, key bindings and standing screen elements. Parts of the spec that concern only DM Bench itself had nothing to run (see [What was not checked](#what-was-not-checked)).
- **When and where.** 6 December 2026, on the owner's Mac (macOS on Apple silicon), with Claude Code signed in to a Claude subscription.
- **Versions.** Claude Code 2.1.337, the native install in `~/.local/bin`, which the terminal runs. TypeScript Agent SDK `@anthropic-ai/claude-agent-sdk` 0.3.337, which bundles its own Claude Code 2.1.337. The Mac also had a leftover Claude Code 2.1.222 from an older npm install (L1).
- **Two routes, compared situation by situation:**
  1. **The terminal.** `claude` run interactively in a Herdr pane and read as screen text, about once a second while Claude worked: the normal view, the detailed view (ctrl+o), and any other view a situation opens.
  2. **The SDK route.** The TypeScript Agent SDK's `query()` with streaming input (an async-iterable prompt), `pathToClaudeCodeExecutable` set to the installed `claude`, and `ANTHROPIC_API_KEY` removed from the child process's environment. Every SDK message was logged with a timestamp, together with process listings. What this route delivers is what DM Bench's Host would receive.
- **Also `claude -p`.** A few comparisons also used `claude -p --output-format stream-json`; they say so.
- **Defaults on that Mac.** Default Model Opus 5.5 at high effort and permission mode `auto`, both from the user's settings. Thinking summaries were off (the user setting `showThinkingSummaries` was not set). The terminal used the `fullscreen` renderer. Some runs used Haiku 5.5 or another Model to save cost; those runs name the Model.
- **Test material.** Scratch folders without git, holding small text files, a minimal stdio MCP server declared in `.mcp.json` (named `bench` in one folder), and project hooks, skills, a command and an agent made for the check. No real API key was set; the key check used a dummy value. The clipboard was never touched.
- **Currency.** These surfaces change almost daily. Every finding holds for Claude Code 2.1.337 and SDK 0.3.337 on that date, and for nothing later. A ticket that builds on a finding re-checks it by running the Claude Code and SDK versions it targets.
- **Evidence.** The screen captures and SDK logs stay outside this repository because they contain personal data. Each finding says what was seen.

### How to read a finding

Each finding starts with its claim in one sentence. Then:

- **Terminal:** what the terminal showed. Text in double quotes is the wording of the terminal or of Claude Code; `<…>` marks a value left out.
- **SDK route:** what arrived through the SDK, with the real option, method, message type or field names.
- **How sure:** `observed in both routes`, `observed in one route` (naming which), or `not observed` with the reason.

Message types are written as `type/subtype`, for example `system/init`.

## Sessions

**S1. Claude Code gives every Session a session id, which the conversation itself does not show.**
- **Terminal:** the id appears in `/status` ("Session ID: <id>") and in the line printed on exit, "Resume this session with: claude --resume <id>". That line is printed even for a Session without a prompt, and it repeats start flags such as `--model haiku` or `--permission-mode default`.
- **SDK route:** `session_id` is on `system/init` and on every message. A streaming-input query sends no `system/init` before its first prompt, and then one at the start of every turn. Before any prompt, `initializationResult()`, `supportedModels()`, `supportedCommands()` and `getContextUsage()` answered. The `sessionId` option, which sets the id up front, was not tried.
- **How sure:** observed in both routes.

**S2. Through the SDK Claude Code lists all of a folder's Sessions, but the terminal's own list hides the ones started through the SDK.**
- **Terminal:** `/resume` opens a picker grouped by folder that shows each Session's title, age, git branch and size, with "Space to preview · Enter to resume · ctrl+a to show all projects · ctrl+b to only show current branch · ctrl+r to rename · Esc to close". It listed only Sessions started in the terminal. The SDK-started Sessions in the same folder were missing, and its search found none of them ("No sessions match …"), even after one of them had been continued in the terminal.
- **SDK route:** `listSessions({dir})` listed every Session of the folder, from both routes. `listSessions({dir, includeProgrammatic: false})` returned only the terminal-started ones, the same filter the terminal applies. `getSessionInfo()` returned `sessionId`, `summary`, `customTitle`, `firstPrompt`, `createdAt`, `lastModified`, `fileSize`, `gitBranch` and `cwd`. Each transcript entry records its origin as `entrypoint: "cli"` or `entrypoint: "sdk-ts"`.
- **How sure:** observed in both routes.

**S3. Claude Code titles each Session by itself; through the SDK the title must be read, because it never arrives in the stream.**
- **Terminal:** during the first turn Claude Code wrote a title. It showed as the terminal window's title (with a busy mark while Claude worked), in the `/resume` picker, and as "Session name" in `/status`.
- **SDK route:** SDK-started Sessions got a title the same way (an `ai-title` entry in the transcript), but in no run did it arrive as a message. `getSessionInfo()` and `listSessions()` return it as `summary` and also as `customTitle`, which `sdk.d.ts` describes as the "User-set session title via /rename". A title passed with the `title` option arrived as a `system/session_title_changed` message, which `sdk.d.ts` does not declare. That message also arrived when a titled Session was resumed.
- **How sure:** observed in both routes.

**S4. Both routes can rename a Session, but a name set through the SDK does not appear everywhere in the terminal.**
- **Terminal:** `/rename <name>` printed "⎿ Session renamed to: <name>". The name then appeared on the border of the prompt box and in the window title.
- **SDK route:** `renameSession()` changed `summary` and `customTitle`. When that Session was opened in the terminal, the new name showed as the window title and as "Session name" in `/status`, but not on the prompt box border.
- **How sure:** observed in both routes.

**S5. Resuming by session id works in both directions and keeps the id and the context; from the terminal, the id is the only way back to a Session started through the SDK.**
- **Terminal:** `claude --resume <id>` on an SDK-started Session showed the whole earlier conversation, rendered, kept the same id, and answered a question about an earlier answer correctly. Its `/resume` picker never offered such a Session (S2). The terminal shows ids only in `/status` and in its exit line (S1).
- **SDK route:** `resume: "<id>"` on a terminal-started Session kept the same `session_id` and answered a question about an earlier terminal turn correctly.
- **How sure:** observed in both routes.

**S6. Resuming through the SDK does not replay the earlier conversation into the stream; the transcript reader returns it.**
- **Terminal:** on resume the terminal draws the whole earlier conversation from Claude Code's transcript.
- **SDK route:** after `resume`, only the new turn's messages arrived. `getSessionMessages(id)` returned the stored conversation, including turns that had been added in the terminal.
- **How sure:** observed in both routes.

**S7. Some content never passes through the SDK stream and exists only in Claude Code's transcript.**
- **Terminal:** a turn was added in the terminal to a Session started through the SDK. A Session that the SDK side had closed in the middle of an answer showed the complete answer when it was resumed in the terminal.
- **SDK route:** the terminal's turn never reached the SDK side's stream; `getSessionMessages()` read it from the transcript. When the SDK side called `close()` in the middle of a counting answer, the stream ended at "37 thirty-seven", while Claude Code finished the answer to "60 sixty" and saved it in the transcript.
- **How sure:** observed in both routes.

**S8. Running one Session in two places at once loses messages, and nothing warns about it.**
- **Terminal:** `claude --resume <id>` opened a Session that an SDK query still held open, with no warning, and answered a turn there. Resumed again later, the terminal showed only its own line of turns.
- **SDK route:** the SDK side's next turn did not know the terminal's turn: asked to list the words it had replied with, it gave "1. one 2. three" and left out "two". Both turns were appended to the same transcript after the same parent entry, so the conversation forked; afterwards `getSessionMessages()` returned the SDK side's branch.
- **How sure:** observed in both routes.

**S9. Several Sessions run side by side, each as its own process.**
- **Terminal:** two Sessions at once were not run in the terminal.
- **SDK route:** two queries started at the same moment in two folders ran as two `claude` processes; both answered and both ended (Haiku 5.5).
- **How sure:** observed in one route (SDK).

**S10. One running Session is one Claude Code process, which stays alive between turns and is gone shortly after the Session is closed.**
- **Terminal:** each terminal Session was one `claude` process, with Claude's shell commands running as its child processes.
- **SDK route:** each `query()` started exactly one process, `<path to claude> --output-format stream-json --verbose --input-format stream-json --permission-prompt-tool=stdio`, with the user's MCP servers as its child processes. A streaming-input query kept the same process across turns and while idle, and subagents ran inside it. Two seconds after the stream ended, no `claude` process was left. After `close()` in the middle of a turn the process lived about 1.9 seconds longer, and the message iterator ended only when the process was gone.
- **How sure:** observed in both routes.

**S11. In short Sessions one Claude Code process used about 0.3 GB of memory, plus its own MCP servers.**
- **Terminal:** the memory of the terminal's own process was not measured.
- **SDK route:** the `claude` process measured 292 to 337 MB resident during short runs, and 303 to 306 MB while it waited with no prompt sent. Each process also started its own copies of the user's MCP servers as separate processes. Memory over a long Session was not measured.
- **How sure:** observed in one route (SDK).

**S12. Both routes write each Session as a JSONL transcript under `~/.claude/projects/`.**
- **Terminal and SDK route:** transcripts were written to `~/.claude/projects/<folder path with "/" and "_" replaced by "-">/<session id>.jsonl`, some with a sidecar folder `<session id>/` beside them, for Sessions from both routes. A one-prompt SDK Session produced a transcript of about 0.2 to 0.3 MB, because the transcript also records the API requests. With `CLAUDE_CONFIG_DIR` set to another folder, the transcripts went under that folder's `projects/`. How long Claude Code keeps transcripts was not observed (N6).
- **How sure:** observed in both routes.

**S13. The terminal cannot delete a single Session; the SDK declares calls for it that were not run.**
- **Terminal:** the `/resume` picker offers preview, rename and filters but no delete (S2). Removing exists only in the agents view for background Sessions ("ctrl+x to stop", then "ctrl+x again to remove"; T8). `claude --help` lists `claude purge [path]`, "Delete a project's Claude Code data", which was not run.
- **SDK route:** `deleteSession()` and `archiveSession()` are declared in `sdk.d.ts`. They were not run, because they change Claude Code's own files.
- **How sure:** observed in one route (terminal); the SDK calls were not observed.

**S14. Both routes make it possible to tell a running Session from an idle one or one waiting for an answer, but not through a state message.**
- **Terminal:** while a turn runs, a working line and "esc to interrupt" in the footer; a pending card holds the Session until it is answered; the window title carries a busy mark.
- **SDK route:** every turn ends with a `result` message. A pending permission request or question waits in the `canUseTool` callback until it is answered. `initializationResult()` reported `session_state: "idle"` before the first prompt. The message `system/session_state_changed`, which `sdk.d.ts` declares with the states `idle`, `running` and `requires_action`, arrived in no run (N1).
- **How sure:** observed in both routes; `session_state_changed` not observed.

## The conversation

**C1. In both routes an answer arrives while it is being written.**
- **Terminal:** after about six seconds of the working line ("thinking with high effort"), the answer grew a few wrapped lines at a time over about two seconds.
- **SDK route:** with `includePartialMessages: true`, 46 `stream_event` messages carrying `text_delta` arrived, a median of 50 ms apart, followed by the complete `assistant` message.
- **How sure:** observed in both routes.

**C2. The terminal renders markdown; the SDK delivers the raw markdown.**
- **Terminal:** a "## Demo" heading in bold without the hashes, bullets as "- ", and fenced code without the fences and with syntax colours.
- **SDK route:** the raw markdown text, including "## Demo" and the fenced block.
- **How sure:** observed in both routes.

**C3. By default neither route shows any thinking text.**
- **Terminal:** while Claude thinks, only the working line, for example "✳ Bloviating… (3s · ↓ 150 tokens · thinking with high effort)", and afterwards "thought for 1s" in that line. No thinking text, not in the detailed view either.
- **SDK route:** the `thinking` block arrived with empty text, plus `system/thinking_tokens` messages carrying `estimated_tokens`. `claude -p` likewise delivered an empty thinking block.
- **How sure:** observed in both routes.

**C4. Thinking summaries appear only when they are asked for, and the user's terminal setting does not ask for them on the SDK route.**
- **Terminal:** with the user setting `showThinkingSummaries: true`, a collapsed "Thought for 3s" line appeared above the answer, with the summary text in the detailed view. A default terminal that resumed a Session whose transcript already held summaries showed "Thought for 2s" and, in the detailed view, the summary after "∴". The stored capture of the detailed view comes from that resumed Session.
- **SDK route:** `thinking: {type: "adaptive", display: "summarized"}` brought summary text (19 `thinking_delta` events, 205 characters). The option `settings: {showThinkingSummaries: true}` brought only empty text, and so did `claude -p` with that setting.
- **How sure:** observed in both routes.

**C5. The terminal's normal view folds finished tool calls into count lines; its detailed view shows each call in full.**
- **Terminal:** normal-view lines such as "Read 1 file", "Ran 2 shell commands", "Called bench 2 times, ran 1 shell command", "Listed 1 directory", and "Read 1 file · 1 failed" with the failure in red; while calls run, "Reading 1 file…" or "Calling bench 2 times, running 1 shell command…". File edits and new files are shown one by one (C7). The detailed view shows every call with its input and its full output.
- **SDK route:** every `tool_use` block with its full input and every `tool_result`, plus a structured `tool_use_result` on the `user` message that carries the result. No `tool_use_summary` message arrived, so nothing in the stream groups the calls.
- **How sure:** observed in both routes.

**C6. Claude Code's tool search is hidden in the terminal but arrives through the SDK.**
- **Terminal:** before calling a tool of a project MCP server, Claude called `ToolSearch`, because Claude Code loads MCP tools only when they are needed. The call is in the transcript, but it appeared in neither view.
- **SDK route:** `ToolSearch` arrived as an ordinary `tool_use`, with its input (`{"query": "+bench echo lines"}`) and its result.
- **How sure:** observed in both routes.

**C7. The terminal draws file edits as a numbered diff; the SDK delivers a structured patch.**
- **Terminal:** "⏺ Update(notes.txt) ⎿ Added 1 line, removed 1 line", then the changed lines numbered, on red and green backgrounds, with a darker highlight on the changed words, in both views. A new file: "⏺ Write(hello.py) ⎿ Wrote 1 line to hello.py" and its numbered content.
- **SDK route:** the `Edit` input has `old_string` and `new_string`. Its `tool_use_result` has `filePath`, `oldString`, `newString`, `originalFile`, `userModified` and `structuredPatch`, a list of hunks with `oldStart`, `oldLines`, `newStart`, `newLines` and `lines` (each line prefixed " ", "-" or "+"). The `Write` result has `type: "create"`, `content` and an empty `structuredPatch`. The word-level highlight is not in the data.
- **How sure:** observed in both routes.

**C8. The terminal shows a shell command's output only in its detailed view; the normal view shows the command only while it runs.**
- **Terminal:** while running, the normal view shows the command's description and the command ("Printing hi ⎿ $ echo hi"); once done, it is folded into "Ran N shell commands" with no output. The detailed view shows "⏺ Bash(echo hi) ⎿ hi", and all 120 lines of `seq 1 120`.
- **SDK route:** the `tool_use` input has `command` and `description`; `tool_use_result` has `stdout`, `stderr` and `interrupted`. A failing command arrives as a `tool_result` with `is_error: true` and the error text.
- **How sure:** observed in both routes.

**C9. The terminal draws MCP tool calls generically; through the SDK they are ordinary tool calls.**
- **Terminal:** normal view "Called bench 2 times", with no tool name, input or output; detailed view "⏺ bench - echo (MCP)(text: "ping") ⎿ echo: ping".
- **SDK route:** a `tool_use` named `mcp__bench__echo` with the input `{"text": "ping"}`, and a `tool_result` with the content `[{"type": "text", "text": "echo: ping"}]`. `system/init.mcp_servers` lists each server with `name`, `status` and `source`, here `{"name": "bench", "status": "pending", "source": "project"}`.
- **How sure:** observed in both routes.

**C10. The terminal's normal view hides all tool output, long or short, and the detailed view shows all of it.**
- **Terminal:** no output of read, shell or MCP calls appeared in the normal view (for example `seq 1 120`, or an MCP call returning 40 lines). The detailed view showed it in full. No per-item expansion and no "+N lines" marker was seen; the detailed view is one switch for the whole conversation (T5).
- **SDK route:** the full output, in `tool_result` and `tool_use_result`.
- **How sure:** observed in both routes.

**C11. The terminal says why a call ran without asking, and the SDK carries that reason.**
- **Terminal:** "⎿ Allowed by auto mode" under a tool call in the detailed view. A file read had no such line.
- **SDK route:** `user` messages carry `tool_result_meta[].permission_decision`, for example `{decision: "accept", source: "config", reason_type: "classifier"}` for the calls the terminal marked, and `reason_type: "mode"` for the read. `tool_result_meta` is not declared in `sdk.d.ts`.
- **How sure:** observed in both routes.

**C12. Subagent activity reaches the SDK route in full, except for token streaming, and the sentences a subagent writes between its tool calls arrive only when forwarding is on.**
- **Terminal:** captured from a `general-purpose` subagent earlier the same day: "⏺ Agent(<description>)", "⎿ Backgrounded agent (↓ to manage · ctrl+o to expand)", a status row with the subagent's type, task, time and tokens, "✻ Waiting for 1 background agent to finish", "› Message from @general-purpose (ctrl+o to expand)", and "⏺ Agent "<description>" finished · 8s". The same run also opened a separate view per subagent with its tool calls, their output, the text it writes between them, and a box for sending it a message; no screen capture of that view was kept.
- **SDK route:** the `Agent` `tool_use`, then `system/task_started` (with `prompt`, `subagent_type`, `is_backgrounded: false` and `tool_use_id`), `system/task_progress` (with `usage` and `last_tool_name`), `system/task_updated` and `system/task_notification` (with `status: "completed"` and `usage`). The subagent's own tool calls and results carry `parent_tool_use_id`, and its report came back as a `SubagentHandback` tool call. No `stream_event` arrived for the subagent. Its in-between sentences, such as "I'll list the sample/ folder.", arrived only with `forwardSubagentText: true`. In all four SDK runs, and with `claude -p`, the subagent ran in the foreground, while the terminal had backgrounded it for the same prompt.
- **How sure:** observed in both routes. Sending a message to a running subagent through the SDK was not tried.

**C13. On Opus 5.5 with the default tools, Claude Code has no todo tools, so no todo list appears in either route.**
- **Terminal:** a four-step job (create three files, then list them) ran without a todo list. The tool list Claude Code sent to the API, as recorded in the transcript, had no `TodoWrite` and no `TaskCreate`, `TaskUpdate` or `TaskList`.
- **SDK route:** `system/init.tools` had none of them either. It lists `Task` (subagent calls arrive as `Agent`) and `TaskStop`. Claude did the job in one Bash call, and nothing todo-like arrived.
- **How sure:** observed in both routes. Other Models were not checked.

**C14. Tool errors show in both routes; retries and rate-limit warnings could not be provoked.**
- **Terminal:** a failing command: "Read 1 file · 1 failed" (red) in the normal view; in the detailed view "⏺ Bash(cat missing-file.txt) ⎿ Error: Exit code 1" followed by "cat: missing-file.txt: No such file or directory". No rate-limit notice appeared during normal use.
- **SDK route:** a `tool_result` with `is_error: true` and the same text. A `rate_limit_event` arrived in almost every run, though not with every turn. Its `rate_limit_info` had `status: "allowed"`, `rateLimitType: "seven_day"`, `resetsAt`, `overageStatus`, and `unifiedWindows.seven_day.utilization`; `unifiedWindows` is not declared in `sdk.d.ts`. The terminal showed nothing for this event.
- **How sure:** observed in both routes for tool errors and for the "allowed" event. `api_retry`, a rate-limit warning and a rejection were not observed, because they could not be provoked.

**C15. The SDK reports tokens and cost at the end of every turn; the terminal shows cost only when asked.**
- **Terminal:** during a turn the working line counts output tokens ("↓ 525 tokens"); afterwards "✻ Brewed for 8s · done 10:07 PM", with no tokens or cost. `/cost` and `/usage` open one Usage panel: "Estimated cost", "Total duration (API)", "Total code changes", "Usage by model" with tokens and cost per Model, prompt-cache statistics, the plan's usage for the current week with reset times, and "What's contributing to your usage?".
- **SDK route:** every `result` carries `total_cost_usd`, `usage` (this turn, main loop only), `modelUsage` per Model (with `costUSD` and `contextWindow`), `duration_ms` and `num_turns`. `total_cost_usd` is cumulative over the query and, after `resume`, starts from the total saved in the transcript, including turns made in the terminal. The plan's weekly usage arrives only as `rate_limit_event.rate_limit_info.unifiedWindows.seven_day.utilization`. `result` also carries `model_usage_since_last_result`, which was not examined.
- **How sure:** observed in both routes.

**C16. Context use is a view in the terminal and a method call through the SDK.**
- **Terminal:** `/context` draws a grid of what fills the context, with categories such as "System prompt", "Free space" and "Compact buffer", and counts MCP tools "loaded on-demand".
- **SDK route:** `getContextUsage()` returned the same kind of data without a prompt, including `memoryFiles`. Sending `/context` as a prompt returned a markdown table.
- **How sure:** observed in both routes.

## Writing prompts

**W1. Both routes accept prompts of several lines.**
- **Terminal:** shift+enter added a line, and with more than one line the hint "ctrl+g to edit in Vim" appeared. The `?` panel lists "shift+enter for newline". The sent prompt kept both lines.
- **SDK route:** a prompt string containing `\n` was accepted; the user message echoed back in the stream kept both lines.
- **How sure:** observed in both routes.

**W2. Both routes accept an image in a prompt.**
- **Terminal:** pasting a PNG's path (a bracketed paste, the closest a script gets to drag and drop) turned into "[Image #1]" in the prompt box, and Claude named both colours of the image correctly. The `?` panel lists "ctrl+v to paste images"; that was not tried, to leave the clipboard alone.
- **SDK route:** a `user` message whose content held a `text` block and an `image` block (base64 PNG) was answered correctly.
- **How sure:** observed in both routes. Pasting from the clipboard was not observed.

**W3. Mentioning a file with "@" works in both routes, but only the terminal offers a list to pick from.**
- **Terminal:** typing "@" opened a picker of files and folders, plus MCP resources marked "◇", filtered fuzzily while typing and showing five rows at a time; Tab completed "@notes.txt". After sending, "⎿ Read notes.txt (1 line)" appeared under the prompt.
- **SDK route:** "@notes.txt" in a prompt was expanded as well: Claude answered from the file without a tool call. No message reports that a file was attached. No public method lists files: `sdk.d.ts` declares a `file_suggestions` control request, but `Query` has no method for it. Sent through the `Query` object's undocumented `request()` method, it returned 10 paths for an empty query and an empty list for "no".
- **How sure:** observed in both routes.

**W4. Through the SDK the user's own commands and skills are listed and run, but the SDK's list is not the terminal's menu.**
- **Terminal:** the "/" menu holds built-in commands, user, plugin and project skills and commands, and MCP prompts, with the source in brackets ("(project)", "(user)", "(MCP)"). After Tab a grey hint shows the argument ("/hello-cmd <name>"). A project command typed with an argument ran. In this setup the menu had 142 entries.
- **SDK route:** `supportedCommands()` and `initializationResult().commands` returned 84 entries with `name`, `description`, `argumentHint`, `aliases`, `builtin`, `descriptionEnding` (" (project)"), and on some `menuDescription` or `hostLineRunsOwn`. `system/init` carries `slash_commands` and `skills` with every turn. `system/commands_changed` sent the full list at start, after `reloadSkills()` had picked up a skill written during the Session, and after Claude read a file in a subfolder that has its own `.claude/skills`. A project skill and a project command sent as "/name" prompt text ran correctly. Compared with the terminal's menu, 66 entries were missing from `supportedCommands()`: terminal-only built-ins such as `/help`, `/resume`, `/permissions`, `/hooks`, `/memory`, `/plan`, `/exit`, `/export`, `/theme` and `/status`, the MCP prompts, and a skill provided by an MCP server. 8 entries were in `supportedCommands()` but not in the menu, among them `agents`, `extra-usage` and `heapdump`. Skills synced from claude.ai are named `anthropic-skills:<name>` in the terminal and in `system/init.slash_commands`, but `<name>` in `supportedCommands()`, with the prefixed name as an alias.
- **How sure:** observed in both routes.

**W5. Through the SDK, commands that only work in the terminal come back at once and cost nothing, most of them with a marker.**
- **Terminal:** these commands open views of their own; they were not compared one by one.
- **SDK route:** `/help`, `/resume`, `/permissions`, `/hooks`, `/memory`, `/plan` and `/exit` each came back at once as an `assistant` message whose `message.model` is "<synthetic>", with text such as "/help isn't available in this environment." and a top-level field `local_command_outcome: {"kind": "unavailable_headless"}`, followed by a `result` with `num_turns: 0` and no cost. `local_command_outcome` is not declared in `sdk.d.ts`. `/focus` answered "/focus isn't available here yet" without that field. Some commands answer with text instead: `/config` (a "Usage: /config key=value …" setter), `/model` ("Current model: …"), `/mcp` (a one-line server count ending "Use `/mcp` in the terminal for details."), `/context` (a markdown table), `/color` ("Session color set to: blue") and `/reload-plugins` ("Reloaded: …"). `system/init.terminal_slash_commands` names `doctor`, `send-to-project`, `color`, `focus` and `reload-plugins`.
- **How sure:** observed in one route (SDK).

**W6. The terminal refuses an unknown command; the SDK route sends it to Claude.**
- **Terminal:** "∷ Unknown command: /no-such-command", without calling the Model. The menu showed "No commands match …".
- **SDK route:** "/no-such-command" went to Claude as an ordinary prompt and cost one paid turn.
- **How sure:** observed in both routes.

**W7. A follow-up sent while Claude is working is taken into the running turn in both routes.**
- **Terminal:** the follow-up showed under the prompt as "⎿ Queued · ctrl+enter to send now", with the placeholder "Press up to edit queued messages". After the next tool call it moved into the conversation, and Claude answered it within the same turn.
- **SDK route:** a second streamed `user` message without `priority`, sent after the first `tool_use`, was taken into the running turn after the next tool result: one `result`, whose answer honoured the follow-up. With `priority: "later"` it waited and ran as a separate turn after the first `result`. No message reports the queued state.
- **How sure:** observed in both routes.

## Permissions and questions

**P1. The terminal asks whether a folder is trusted before anything runs; the SDK route asks nothing and runs the folder's hooks and MCP servers at once.**
- **Terminal:** in a folder it had never trusted, a full-screen dialog came first: "Accessing workspace: <folder> / Quick safety check: Is this a project you created or one you trust? … / ⚠ This folder configures hooks that can run commands without asking, declared in .claude/settings.json / Trusting this folder loads .claude/settings.json (runs commands) and .mcp.json here or above (MCP servers). / ❯ No, exit / Yes, I trust this folder". While it was open, no hook ran and no MCP server started. "No, exit" printed "Claude Code didn't start because this folder isn't trusted. Run claude again and choose Yes, or run it in another folder."
- **SDK route:** in the same never-trusted folder, the folder's `SessionStart` hook ran about 0.2 seconds after `query()` and the server from its `.mcp.json` started about 0.1 seconds later, before any prompt and without any question. `system/init.mcp_servers` listed that server as `connected` with `source: "project"`. The SDK run did not mark the folder as trusted: the terminal still showed its trust dialog there afterwards. Nothing in the SDK route reports whether a folder is trusted.
- **How sure:** observed in both routes.

**P2. The terminal asks separately about every new MCP server in a folder's `.mcp.json`, also in folders it trusts.**
- **Terminal:** "New MCP server found in this project: <name> / MCP servers may execute code or access system resources. All tool calls require approval. … / Use this MCP server / Use this and all future MCP servers in this project / ❯ Continue without using this MCP server / Enter to confirm · Esc to reject". "Continue without" is preselected. It came after the trust dialog, and also in folders that needed no trust dialog. In an explicitly trusted folder, "Use this MCP server" wrote `{"enabledMcpjsonServers": ["<name>"]}` into the folder's `.claude/settings.local.json`. In folders trusted only through a parent folder (P3), the terminal said "your MCP server choices apply to this session only (workspace not explicitly trusted; .claude/settings.local.json is gated) · to persist, add them to enabledMcpjsonServers in ~/.c…" and asked again on the next start. Yet afterwards that folder's `.claude/settings.local.json` held the server under `enabledMcpjsonServers` and, after a later "Continue without", also under `disabledMcpjsonServers`.
- **SDK route:** no question. SDK runs started a folder's `.mcp.json` server when no entry existed for it (P1) and while it was listed as enabled, and did not start it once it was listed in `disabledMcpjsonServers`.
- **How sure:** observed in both routes.

**P3. Folders inside a folder the terminal trusts get no trust question.**
- **Terminal:** scratch folders below a folder trusted earlier showed no trust dialog, and their hooks ran without asking. The question about each new MCP server still came (P2).
- **SDK route:** exposes no trust state (P1).
- **How sure:** observed in one route (terminal).

**P4. The SDK's callback receives everything a permission card needs except the card's own sentences.**
- **Terminal:** a file write: "Create file / e1.txt / <numbered preview> / Do you want to create e1.txt? / ❯ 1. Yes / 2. Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab) / 3. No / Esc to cancel · Tab to amend · ctrl+x r to report unwanted prompt". A shell command: "Bash command / <description> / <command> / Do you want to proceed? / ❯ 1. Yes / 2. Yes, and always allow access to <folder> from this project / 3. Yes, and switch to auto mode · auto mode handles these prompts for you / 4. No / Esc to cancel · Tab to amend · ctrl+x r to report unwanted prompt".
- **SDK route:** `canUseTool(toolName, input, options)` received the full tool input (`file_path` and `content`; `command` and `description`) and, in `options`, `suggestions`, `displayName` ("Write", "Bash"), `description` ("e1.txt", "Create empty file t1.txt"), `blockedPath` (shell commands only), `toolUseID` and `requestId`. `title`, which `sdk.d.ts` documents as the "Full permission prompt sentence", never arrived.
- **How sure:** observed in both routes.

**P5. Allowing and denying work in both routes, and a deny that also stops the turn behaves like Esc on a terminal card.**
- **Terminal:** "1. Yes" ran the call. Esc on the card printed "Did not run 1 call", "⎿ Interrupted · What should Claude do instead?" and ended the turn. Claude was told "The user doesn't want to proceed with this tool use. The tool use was rejected … STOP what you are doing and wait for the user to tell you how to proceed."
- **SDK route:** `{behavior: "allow", updatedInput}` ran the call. `{behavior: "deny", message, interrupt: true}` replaced the message with that same STOP text, added a `user` message "[Request interrupted by user for tool use]", and ended the turn with a `result` of subtype `error_during_execution` (`is_error: true`, `terminal_reason: "aborted_tools"`). With the input stream left open, the next prompt was answered with the context kept ("you rejected the Bash call, so nothing was created"), and the stream ended cleanly on `close()`. A deny without `interrupt` let the turn go on.
- **How sure:** observed in both routes.

**P6. "For the rest of the Session" matches between the routes for file edits, but not for shell commands.**
- **Terminal:** on a file card, "2. Yes, and switch to accept edits … for this session" switched the footer to "⏵⏵ accept edits on (shift+tab to cycle)", and the next edit was not asked about. A shell card has no choice limited to the Session: "2. Yes, and always allow access to <folder> from this project", chosen for `touch t2.txt`, did not stop `touch t3.txt` from being asked about, and no `.claude/settings.local.json` was written. "3. Yes, and switch to auto mode" switched the footer to "⏵⏵ auto mode on".
- **SDK route:** for a file write, `suggestions` was `[{type: "setMode", mode: "acceptEdits", destination: "session"}]`. Returned as `updatedPermissions`, it produced a `system/status` message with `permissionMode: "acceptEdits"`, and the next write was not asked about. For a shell command, `suggestions` held three entries: `addRules` for exactly that command (`toolName: "Bash"`, `ruleContent: "touch t1.txt"`; for `mkdir` the rule was `"mkdir newdir2 *"`) with `destination: "localSettings"`; `addDirectories` with the working folder for the Session; and `setMode` `acceptEdits` for the Session. Returning all three wrote `{"permissions": {"allow": ["Bash(touch t2.txt)"]}}` into the folder's `.claude/settings.local.json` and switched the Session to `acceptEdits`. Auto mode was never among the suggestions. Neither route offered "allow this kind of command for this Session".
- **How sure:** observed in both routes.

**P7. The terminal wraps a deny note in its own wording; a bare note sent through the SDK was not followed.**
- **Terminal:** Tab on "4. No" turned it into "4. No, and tell Claude what to do differently" with a text field. Claude received "The user doesn't want to proceed with this tool use. … To tell you how to proceed, the user said:" followed by the note and "Note: The user's next message may contain a correction …", and it followed the note. The conversation shows "Not run · rejected", not the note.
- **SDK route:** `{behavior: "deny", message: "<note>"}` passed the note word for word as an `is_error` tool result, and Claude did not follow it: "That would be a different action from the one you asked for, so I didn't do it." The same note wrapped in the terminal's wording was followed. A deny note on a plan (P13) was followed without the wrapper. Each variant was tried once.
- **How sure:** observed in both routes.

**P8. Claude's multiple-choice questions reach the same callback, carrying everything the terminal shows except two options the terminal adds itself.**
- **Terminal:** "☐ Fruit / Which fruit do you prefer? / ❯ 1. Apple – … / 2. Banana – … / 3. Cherry – … / 4. Type something. / 5. Chat about this / Enter to select · ↑/↓ to navigate · Esc to cancel". Afterwards: "⏺ Answered Claude's questions: ⎿ · Which fruit do you prefer? → Banana".
- **SDK route:** `canUseTool("AskUserQuestion", {questions: [{question, header: "Fruit", options: [{label, description}, …], multiSelect: false}]}, options)`, with `requiresUserInteraction: true` in `options`. Answered with `{behavior: "allow", updatedInput: {...input, answers: {"Which fruit do you prefer?": "Banana"}}}`, Claude received "Your questions have been answered: "Which fruit do you prefer?"="Banana". …". "Type something." and "Chat about this" are not in the payload.
- **How sure:** observed in both routes. A free-text answer through the SDK was not observed (N3).

**P9. A pending request waits; nothing timed out within three minutes.**
- **Terminal:** a shell-command card stayed open and unchanged for three minutes and was then answered normally.
- **SDK route:** `canUseTool` stayed pending for 180,342 ms. Its `signal` never aborted, only `system/commands_changed` messages arrived meanwhile, and the late answer was processed normally.
- **How sure:** observed in both routes, for three minutes. Longer waits and an unanswered question were not tried.

**P10. Both routes report the current permission mode, under different names.**
- **Terminal:** the footer shows "⏸ manual mode on", "⏵⏵ accept edits on (shift+tab to cycle)", "⏸ plan mode on (shift+tab to cycle)" or "⏵⏵ auto mode on (shift+tab to cycle)". `claude --help` lists the mode as `manual`; `--permission-mode default` is still accepted.
- **SDK route:** `system/init.permissionMode` with every turn, and a `system/status` message with `permissionMode` after every change: from `setPermissionMode()`, from a permission answer carrying `setMode`, and from a plan approval (back to `default`). `initializationResult().current_permission_mode` reports the mode before any prompt. The SDK calls `default` what the terminal calls "manual".
- **How sure:** observed in both routes.

**P11. Both routes can switch the mode during a Session; bypassing permissions needs a launch flag.**
- **Terminal:** shift+tab cycles manual → accept edits → plan → auto → manual; bypassPermissions and dontAsk are not in the cycle. `/plan` printed "⎿ Turned on plan mode". Card options switch modes too (P6).
- **SDK route:** `setPermissionMode()` returned `{mode}` for `plan`, `acceptEdits`, `dontAsk`, `default` and `auto`, and accepted `"manual"`, answering `default`. `bypassPermissions` was refused: "Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions".
- **How sure:** observed in both routes.

**P12. A new Session starts in the mode its settings define.**
- **Terminal:** with no flag, "⏵⏵ auto mode on" (the user setting). A folder whose `.claude/settings.json` sets `permissions.defaultMode` to `"plan"` started in "⏸ plan mode on"; with `"acceptEdits"`, in "⏵⏵ accept edits on".
- **SDK route:** with no `permissionMode` passed, `auto`; in those two folders, `plan` and `acceptEdits`. With `settingSources` that leave the user's settings out (`[]`, `["project"]`, `["local"]`), the mode was `default`.
- **How sure:** observed in both routes.

**P13. Plan approval reaches the same callback, as a request for the tool `ExitPlanMode`.**
- **Terminal:** in plan mode, entered with `/plan` or shift+tab, the approval screen reads "Ready to code? / Here is Claude's plan: … / Would you like to proceed? / ❯ 1. Yes, and use auto mode / 2. Yes, manually approve edits / 3. Tell Claude what to change / shift+tab to approve with this feedback / ctrl+g to edit in Vim · plans/<name>.md". (The check set `plansDirectory: "plans"` to keep plan files inside the scratch folder.) Rejecting with feedback brought a revised plan. "2. Yes, manually approve edits" returned to "⏸ manual mode on", and the next write showed a normal card. The conversation keeps "⎿ Rejected Claude's plan:" with the plan in a box, and "⏺ Approved Claude's plan ⎿ Plan saved to: plans/<name>.md · /plan to edit".
- **SDK route:** a Session started with `permissionMode: "plan"` sent `canUseTool("ExitPlanMode", {plan, planFilePath}, options)`, with `requiresUserInteraction: true` and no `suggestions`. A deny with a message brought a revised plan. An allow produced `system/status` with `permissionMode: "default"` and the tool result "User has approved your plan. You can now start coding. …", followed by an ordinary write request. Claude wrote the plan file itself with a Write that was not asked about.
- **How sure:** observed in both routes. Plan mode entered by Claude itself (`EnterPlanMode`) was not tried.

**P14. On the SDK route one callback carries permission requests, questions and plan approvals, and in `auto` mode runs without a question never called it.**
- **SDK route:** file writes, shell commands, `AskUserQuestion` and `ExitPlanMode` all arrived at the one `canUseTool` callback (P4, P8, P13). In the runs that kept the user's `auto` mode and asked no question, `canUseTool` was never called: auto mode allowed every call itself (C11).
- **How sure:** observed in one route (SDK).

## Model

**M1. Both routes can start a Session on a chosen Model.**
- **Terminal:** `claude --model haiku` started with the header "Haiku 5.5 · <plan>".
- **SDK route:** the option `model: "haiku"` gave `system/init.model: "claude-haiku-5-5"`, and every `assistant` message carried `message.model: "claude-haiku-5-5"`.
- **How sure:** observed in both routes.

**M2. Both routes can switch the Model during a Session; only the terminal warns about the cost and offers to save the choice.**
- **Terminal:** `/model`, a Model, then `s` ("s to use this session only") brought "Switch model? / Your next response will be slower and use more tokens. / This conversation is cached for the current model. Switching to Haiku 5.5 means the full history gets re-read.", and after confirming, "⎿ Set model to Haiku 5.5 for this session only". The picker says "Your pick is the default for new sessions. For other models, use --model." and offers "Enter to save", which was not pressed. The detailed view shows the Model of each reply ("10:12 PM claude-opus-5-5", then "10:12 PM claude-haiku-5-5").
- **SDK route:** `setModel("haiku")` resolved, the next `system/init` and replies carried `claude-haiku-5-5`, and nothing asked for confirmation. The prompt text `/model haiku` answered "Set model to `Haiku 5.5` for this session only". An unknown name was refused: "Model '<name>' not found". The user's settings file was unchanged afterwards.
- **How sure:** observed in both routes.

**M3. Both routes can set the effort, but the SDK route cannot read back through a declared field which effort is in force.**
- **Terminal:** `/effort` shows a slider from "Faster" to "Smarter" over low, medium, high, xhigh and max, with a cost line per level ("~0.7x", "~1.5x" or "~2.5x the estimated cost of medium (the default)"; for max "May use excessive tokens resulting in long response times or overthinking. Use sparingly for the hardest tasks. (~5.2x)"), and a toggle "Ultracode off" ("Ultracode: dynamic workflows on every task", Tab to toggle). Below max the dialog offers "s to use this session only · Enter to save"; at max it offers only "Enter to use this session only". Saving was not tried. The Model picker shows an effort row per Model with that Model's default marked "(default)" (Opus 4.7: xHigh, Opus 4.6: High, Haiku 5.5: Medium), and "○ Effort not supported for Haiku 4.5". The effort is always visible: in the header ("Opus 5.5 with high effort"), above the prompt ("● high · /effort") and in the working line.
- **SDK route:** `supportedModels()` gives `supportsEffort` and `supportedEffortLevels` per Model, the same levels the picker allowed. The option `effort: "low"` and, during the Session, `applyFlagSettings({effortLevel: "max"})` both took effect, as read back through `getSettings()`, a method the SDK object has but `sdk.d.ts` does not declare. The prompt text `/effort low` answered "Set effort level to low (this session only) …", and `/effort` alone answered "Usage: /effort <low|medium|high|xhigh|max|auto|ultracode [on|off]>". `system/init.effort` was `null` in every run, no declared field reported the effort in force, `ModelInfo` has no default effort, and unsupported values were dropped without an error (on Haiku 4.5 no effort applied; `xhigh` on Opus 4.6 became `high`).
- **How sure:** observed in both routes.

**M4. The Model list comes from the installed Claude Code, and the SDK's list matches the terminal's picker.**
- **Terminal:** the picker shows five Models ("Default (recommended)", "Opus 5.5", "Fable 5.2", "Sonnet 5.5", "Haiku 5.5") and "▸ More models" with nine more.
- **SDK route:** `supportedModels()` equals `initializationResult().models`: 14 entries with the same names, descriptions and order; the nine under "More models" carry `overflow: true`. Fields seen: `value`, `resolvedModel`, `displayName`, `description`, `supportsEffort`, `supportedEffortLevels`, `supportsAdaptiveThinking`, `supportsFastMode`, `supportsAutoMode`, `supportsThinkingOff` and `overflow`; the last two are not declared in `sdk.d.ts`. The old 2.1.222 install returned a different list of four. The prompt text `/model` also names aliases that are not in `supportedModels()`: "best", "sonnet[1m]", "opus[1m]", "fable[1m]" and "opusplan".
- **How sure:** observed in both routes.

## Stopping, quitting and coming back

**Q1. Stopping a running shell command works in both routes and ends the command.**
- **Terminal:** Claude Code refused a plain `sleep 60` (T10), so the check used a long Python computation. While it ran, the screen showed the command's description with a timer, "⎿ $ python3 -c … (4s)", "(ctrl+b to run in background)", and "esc to interrupt" in the footer. After Esc: "No result recorded for 1 call" and "⎿ Interrupted · What should Claude do instead?". The Python process was gone two seconds later.
- **SDK route:** on Haiku 5.5, `interrupt()` resolved `{still_queued: []}`. Then arrived a `system/task_notification` with `status: "stopped"`; a `tool_result` "The user doesn't want to proceed … Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. …"; a `user` message "[Request interrupted by user for tool use]"; and a `result` with subtype `error_during_execution`, `is_error: true` and `terminal_reason: "aborted_tools"`. The Python process was gone two seconds later.
- **How sure:** observed in both routes.

**Q2. A stopped Session stays usable in both routes, but Claude is told different things about the stop.**
- **Terminal:** the next prompt worked with the context kept. Claude said the command "did not run: you rejected the Bash call before it started": the tool result the terminal sends lacks the correction paragraph.
- **SDK route:** the next prompt worked with the context kept. Claude said the command "did not finish: it was stopped mid-run, so there is no result".
- **How sure:** observed in both routes.

**Q3. Interrupting a text answer in the terminal keeps the part already written.**
- **Terminal:** ctrl+c during a counting answer interrupted it ("∷ Interrupted · What should Claude do instead?"). The partial answer stayed on screen and was still there after resuming.
- **SDK route:** `interrupt()` during a text-only answer was not tried. `getSessionMessages()` returned the terminal's partial answer followed by a user entry "[Request interrupted by user]".
- **How sure:** observed in one route (terminal).

**Q4. The terminal needs ctrl+c twice to quit, and shows a dialog only when background work runs.**
- **Terminal:** on an idle Session, ctrl+c shows "Press Ctrl-C again to exit", and a second ctrl+c exits with the resume line (S1). During a turn, the first ctrl+c interrupts it (Q3). With background work running, quitting opens "Background work is running / The following will stop when you exit: shell · … / ❯ 1. Exit and stop tasks / 2. Move to background and exit / 3. Stay"; option 1 stopped the shell. In the agents view (T8) the hint reads "Press Ctrl-C again to exit · 2 agents will keep running".
- **SDK route:** has no warning of its own; the caller decides when to call `close()` (Q5).
- **How sure:** observed in one route (terminal).

**Q5. `close()` ends the process and what it runs, though not instantly.**
- **Terminal:** a Session closed with `close()` in the middle of an answer could be resumed in the terminal, which showed the complete answer (S7).
- **SDK route:** `close()` during a text answer: the process ended about 1.9 seconds later, and in that window Claude Code completed the answer and saved it, while the stream had already stopped (S7). `close()` during a long shell command: the stream ended, `claude` and the command were both gone within three seconds, and the transcript recorded "Exit code 137". Nothing was left running.
- **How sure:** observed in both routes.

**Q6. Killing the `claude` process outright leaves the shell command it started running.**
- **Terminal:** closing the terminal pane in the middle of a shell command ended the Python process within three seconds. `claude --resume <id>` then showed "Ran 1 shell command · 1 failed", and the detailed view "Error: Exit code 137".
- **SDK route:** after `SIGKILL` to `claude`, the message iterator threw "Claude Code process terminated by signal SIGKILL", and no `result` arrived. The Python command it had started kept running, with process 1 as its parent, until it was ended by hand. Resuming the Session worked: Claude Code added the tool result "[Tool call interrupted: the session ended before this call's result was recorded, so its outcome is unknown …]" and "No response requested.", and Claude answered that it did not know whether the command had finished.
- **How sure:** observed in both routes.

## Setup and login

**L1. The SDK runs whichever Claude Code it is pointed at without checking the version, and its own bundled copy when pointed at none.**
- **Terminal:** `which claude` gave `~/.local/bin/claude` (2.1.337). A second install, 2.1.222, sat at `/opt/homebrew/bin/claude` and was also on the shell's PATH (`which -a` listed both). `/status` warned "⚠ Leftover npm global installation at /opt/homebrew/bin/claude".
- **SDK route:** with `pathToClaudeCodeExecutable`, the SDK ran exactly that path (S10). Without it, the SDK ran its bundled copy, `node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude` (2.1.337 here, the same file size as the installed one), without saying so. Pointed at the 2.1.222 copy, it ran it without complaint. `launchctl getenv PATH` returned nothing; which PATH a program started from the Finder gets was not observed.
- **How sure:** observed in both routes.

**L2. A wrong path fails at once through the SDK.**
- **SDK route:** a path to no file threw at once: "Claude Code native binary not found at <path>. Please ensure Claude Code is installed via native installer or specify a valid path with options.pathToClaudeCodeExecutable." Without a path the bundled copy runs (L1), so a missing install never shows.
- **How sure:** observed in one route (SDK).

**L3. The SDK reports the version of the Claude Code it runs, but does not judge it.**
- **Terminal:** `claude --version` printed "2.1.337 (Claude Code)"; the header reads "Claude Code v2.1.337".
- **SDK route:** SDK 0.3.337 ran 2.1.222 without a warning. `system/init.claude_code_version` was present ("2.1.222"), while `initializationResult()` from that version had neither `claude_code_version` nor `capabilities`. That run used an empty config folder, so it was not signed in and only its start-up was seen.
- **How sure:** observed in both routes for the version; the old version was run only through the SDK.

**L4. When Claude Code is not signed in, the terminal starts its sign-in, and the SDK route fails on the first prompt.**
- **Terminal:** with `CLAUDE_CONFIG_DIR` set to an empty folder, the onboarding opened ("Let's get started. Choose the text style …", then "Select login method: ❯ 1. Claude account with subscription · Individual, Team, or Enterprise / 2. Anthropic Console account · API usage billing / 3. 3rd-party platform · Bedrock, Microsoft Foundry, Google Vertex AI"). The check stopped there. `claude auth status` with the same folder reported `loggedIn: false`.
- **SDK route:** the Session started normally. `accountInfo()` returned `{tokenSource: "none", apiProvider: "firstParty"}` with no `subscriptionType`; `system/init.apiKeySource` was `"none"`, the same value as when signed in. The first prompt brought an `assistant` message with `error: "authentication_failed"` and the text "Not logged in · Please run /login", then a `result` with subtype `success` and `is_error: true`.
- **How sure:** observed in both routes.

**L5. The SDK route uses the subscription login Claude Code already has, without being given anything, and hands the caller account details unasked.**
- **Terminal:** the header names the plan of the login in use ("<Model> with <effort> effort · <plan>"); `/status` shows "Login method: <plan> account".
- **SDK route:** with no credential passed and no key in the environment, every run used the subscription. `accountInfo()` returned `subscriptionType` and `apiProvider: "firstParty"`; `system/init.apiKeySource` was `"none"`; every `result` carries `credential_expires_at`. `accountInfo()` and `initializationResult().account` also return the account's e-mail address and organisation name without being asked. The SDK object has undeclared sign-in methods (`claudeAuthenticate`, `claudeOAuthCallback`); they were not called.
- **How sure:** observed in both routes.

**L6. With an API key in the environment, the terminal asks whether to use it; the SDK route uses it without asking, but says so before the first prompt.**
- **Terminal:** with `ANTHROPIC_API_KEY` set to a dummy value, a dialog came before anything else: "Detected a custom API key in your environment / ANTHROPIC_API_KEY: sk-ant-...<end of the key> / Do you want to use this API key? / Yes / ❯ No (recommended)". It was left unanswered.
- **SDK route:** the key was used, although the user's settings contained `forceLoginMethod: "claudeai"`. Before the first prompt: `system/init.apiKeySource: "ANTHROPIC_API_KEY"`; `accountInfo()` returned `tokenSource: "claude.ai"` and `apiKeySource: "ANTHROPIC_API_KEY"` with no `subscriptionType`; and stderr carried "⚠ claude.ai connectors are disabled because ANTHROPIC_API_KEY or another auth source is set and takes precedence over your claude.ai login · Unset it to load your organization's connectors". The first prompt failed with `error: "authentication_failed"`, "Invalid API key · Fix external API key", and `api_error_status: 401`.
- **How sure:** observed in both routes.

**L7. The SDK route loads the user's setup with no options set, except Claude Code's built-in MCP servers and a skill that an MCP server provides.**
- **Terminal:** in a test folder with a `CLAUDE.md`, a `CLAUDE.local.md`, a project skill, command and agent, and `UserPromptSubmit` hooks in `.claude/settings.json` and `.claude/settings.local.json`: `/memory` listed both memory files, `/context` listed the project agent, skill and command and both memory files, `/hooks` showed both hooks marked "[Project]" and "[Local]", both hooks fired, and Claude quoted a marker from each memory file. `/agents` printed "The /agents wizard has been removed." `/mcp` listed the user's own servers, the claude.ai connectors, "Plugin MCPs" with `easel`, and "Other MCPs" with `claude-artifacts`, `claude-in-chrome` and `computer-use`.
- **SDK route:** with `settingSources` unset, both memory files were in context (`getContextUsage().memoryFiles` lists `CLAUDE.md` as Project and `CLAUDE.local.md` as Local, and Claude quoted both markers without a tool call), both project hooks fired, the user's `SessionStart` hooks ran, and the project agent and skill, the user's installed plugin and the user's own MCP servers were present. Missing compared with the terminal: `claude-artifacts`, `claude-in-chrome`, `computer-use` and `easel` (from Claude Code's built-in Easel plugin), which never appeared, not even after 20 seconds, and a skill that one of the user's MCP servers provides.
- **How sure:** observed in both routes.

**L8. On the SDK route, slower MCP servers and the claude.ai connectors appear only after the first `system/init`.**
- **SDK route:** `system/init.mcp_servers` lists only what is known at that moment. At 0.2 seconds `mcpServerStatus()` showed one user server as `pending` and no claude.ai connectors; at 20 seconds all user servers were `connected` and the claude.ai connectors were listed (one as `needs-auth`). MCP prompts of a server still `pending` were missing from `supportedCommands()`, while `system/init.slash_commands` listed them.
- **Terminal:** not compared over time.
- **How sure:** observed in one route (SDK).

**L9. `settingSources` decides which of the user's settings load on the SDK route.**
- **SDK route:** `[]` loaded no memory file, no hook, no user or project skill and no MCP server, and the mode was `default`. `["user"]` loaded the user's hooks, skills, plugins and MCP servers but no `CLAUDE.md`, and the mode was `auto`. `["project"]` loaded `CLAUDE.md` with the project hook, skill and agent; `["local"]` loaded `CLAUDE.local.md` with the local hook. `["user", "project", "local"]` behaved like leaving the option unset. In the `[]` and `["user"]` runs Claude still found the memory markers by reading the files with Bash, so an answer alone does not show what was loaded. `resolveSettings()` (declared, marked alpha) reported the settings and their sources without starting a process.
- **How sure:** observed in one route (SDK).

**L10. The SDK route offers two different capability lists for feature detection.**
- **SDK route:** `system/init.capabilities` listed 25 values, among them `interrupt_receipt_v1`, `interrupt_send_now_v1` and `ask_user_question_unanswered_v1`. `initializationResult().capabilities` listed 8 and did not include `interrupt_receipt_v1`. Every `system/init` carries `claude_code_version`.
- **How sure:** observed in one route (SDK).

## What the terminal offers beyond the spec

Things the spec does not mention that belong to a group above are recorded there: the Model-switch warning and saving a Model as default (M2); effort cost lines, per-Model default effort and Ultracode (M3); the hidden tool search (C6); "Allowed by auto mode" (C11); the backgrounded subagent (C12); plan usage in the Usage panel (C15); the question about each MCP server and inherited trust (P2, P3); the API-key dialog (L6).

**T1. The terminal shows a working line during a turn and a finished line after it.**
- **Terminal:** during a turn, "✳ Moonwalking… (5s · ↓ 464 tokens · thinking with high effort)", with a random verb, the time, the output tokens and the thinking state; it shows "running PreToolUse hook" while a hook runs and "thought for 1s" once thinking is over, with a tip line underneath ("⎿ Tip: …"). After the turn, "✻ Baked for 1s · done 10:12 PM", extended by "· 1 shell still running" when background work goes on.
- **SDK route:** the pieces arrive as data: `system/status`, `system/thinking_tokens` estimates, `stream_event` deltas, `result.duration_ms`, and `system/task_*` messages for background work. No verbs and no tips.
- **How sure:** observed in both routes.

**T2. The terminal's header, notices and footer rows show version, Model, effort, plan and mode, and a status row that the user's own script draws.**
- **Terminal:** the header shows "Claude Code v2.1.337", "<Model> with <effort> effort · <plan>" and the working folder. Under it, product notices such as "▎ Auto mode is now Claude Code's default permission mode." appeared in a run without the user's settings. The footer shows the mode row, "esc to interrupt" while working, "← 1 agent" when the agents view holds a Session, and the effort indicator "● high · /effort". A further row, "<folder> <Model> Context: <n>%", came from the user's own status-line script (the `statusLine` setting); it was absent when the user's settings were not loaded.
- **SDK route:** the version in `system/init.claude_code_version`, the Model in `system/init.model`, the plan in `accountInfo().subscriptionType`, and context use from `getContextUsage()` or from `usage` and `modelUsage[…].contextWindow`. The SDK route never runs the `statusLine` command. No notices were seen.
- **How sure:** observed in both routes.

**T3. The terminal shows when hooks run; the SDK reports only `SessionStart` hooks unless asked for more.**
- **Terminal:** "⎿ 1 PostToolUse hook ran" under a call in the detailed view, and "running PreToolUse hook" in the working line.
- **SDK route:** `system/hook_started` and `system/hook_response` arrived for `SessionStart` hooks in every run without any option, as `sdk.d.ts` says they always do. Events for other hooks need `includeHookEvents: true`, which no run set.
- **How sure:** observed in one route (terminal) for the other hooks; the `SessionStart` events were observed through the SDK.

**T4. The terminal notes under a prompt what was attached to it; the SDK route sends no such message.**
- **Terminal:** lines such as "⎿ 1 skill available", "⎿ 1 agent type available", "⎿ 4 skills available", and "⎿ Read notes.txt (1 line)" after an "@" mention.
- **SDK route:** nothing comparable arrived in any run.
- **How sure:** observed in one route (terminal).

**T5. The terminal's detailed view has its own keys and shows the time and Model of each reply.**
- **Terminal:** "Showing detailed transcript · ctrl+o to toggle · ↑/↓ to scroll · v to open in vi · ? for shortcuts", a time and Model id above each reply ("10:08 PM claude-opus-5-5"), and the keys "/ to search", "n/N to cycle matches", "{/} to jump between prompts", "[ to print to scrollback" and "g/G to go to top/bottom". Thinking appears as "Thought for 2s" with "∴ <summary>" once summaries exist (C4).
- **SDK route:** `assistant` messages carry `timestamp` and `message.model`. How long Claude thought is not in the stream.
- **How sure:** observed in both routes.

**T6. `/status` gathers version, login, Model, MCP servers and setup warnings in one view.**
- **Terminal:** "Session name", "Session ID", "Session kind: interactive", the folder, "Login method", the Model, a count of MCP servers by state, "Setting sources", and warnings such as "⚠ Leftover npm global installation at /opt/homebrew/bin/claude".
- **SDK route:** the pieces come from `accountInfo()`, `initializationResult()`, `mcpServerStatus()` and `system/init`. The warnings came only from `getStatus()`, a method the SDK object has but `sdk.d.ts` does not declare.
- **How sure:** observed in both routes.

**T7. `/compact` is available through the SDK; a compaction itself was not seen.**
- **Terminal:** `/compact`, "Free up context by summarizing the conversation so far".
- **SDK route:** `supportedCommands()` lists `compact` with `argumentHint` "<optional custom summarization instructions>". No Session grew long enough for Claude Code to compact, so no `compact_boundary` message was seen.
- **How sure:** observed in both routes as a listed command; compaction not observed.

**T8. One key moves a terminal Session into a background agents view that keeps it running after the terminal exits.**
- **Terminal:** ← on an empty prompt showed "Your session moved to the background · enter opens it · esc returns to it · ctrl+c twice exits and it keeps running". The view groups Sessions ("Needs input", "Completed"), lists background Sessions from every folder, and offers "describe a task for a new session", "ctrl+x to stop" then "ctrl+x again to remove", "ctrl+r to rename" and "ctrl+t to pin to top". Claude Code started a daemon (`claude daemon run --origin transient`) with pre-started spare processes and forked the Session into a new session id, which kept running after the terminal exited. `claude stop <id>` and `claude rm <id>` removed it.
- **SDK route:** nothing comparable in the declared API.
- **How sure:** observed in one route (terminal).

**T9. The terminal can send a running shell command to the background, so the turn goes on.**
- **Terminal:** "(ctrl+b to run in background)" under a running command; afterwards "· 1 shell still running" on the finished line, the footer pill "1 shell · ↓ to manage", and a task view ("Status: running / Runtime: 13s / Command: … / Output / No output yet").
- **SDK route:** a running shell command was reported as `system/task_started` with `task_type: "local_bash"`. `backgroundTasks()`, which `sdk.d.ts` describes as the ctrl+b equivalent, and `system/background_tasks_changed` were not observed.
- **How sure:** observed in one route (terminal).

**T10. Claude Code refuses long waits with `sleep` in the foreground.**
- **Terminal:** "Error: Blocked: standalone sleep 60. To wait for a condition, use Monitor with an until-loop (e.g. `until <check>; do sleep 2; done`). …"; for `sleep 25 && echo …`, "Blocked: sleep 25 followed by: echo done-sleeping. …", after which Claude ran the command in the background.
- **SDK route:** not tried (N7).
- **How sure:** observed in one route (terminal).

**T11. The terminal's prompt box has features of its own.**
- **Terminal:** the `?` panel lists "! for shell mode", "/btw for side question", "esc esc to clear input", "ctrl+shift+_ to undo", "ctrl+z to suspend", "ctrl+s to stash prompt", "ctrl+g to edit in $EDITOR", "opt+p to switch model", "ctrl+t to toggle tasks", "shift+↑/↓ to change effort" and "/keybindings to customize". The prompt box offers a predicted next prompt in grey (for example "is it done yet?") and a placeholder such as `Try "how does <filepath> work?"`.
- **SDK route:** `promptSuggestions: true` would bring `prompt_suggestion` messages; no run set it. `/btw` is not in `supportedCommands()`; the SDK's bundle contains an undeclared `askSideQuestion()`. Shell mode was not tried through the SDK. The rest are features of a text box.
- **How sure:** observed in one route (terminal).

**T12. The terminal lets the user send a queued follow-up at once or edit it.**
- **Terminal:** "⎿ Queued · ctrl+enter to send now" and "Press up to edit queued messages" (W7).
- **SDK route:** no declared message or method. The SDK's bundle contains undeclared `updateQueuedMessage`, `sendQueuedNow` and `cancelAsyncMessage`, and `system/init.capabilities` lists `interrupt_send_now_v1`. None was tried.
- **How sure:** observed in one route (terminal).

**T13. Permission cards in the terminal offer a note on any answer and a report button.**
- **Terminal:** "Tab to amend" adds a note to an answer (it was used on "No"; P7), "ctrl+x r to report unwanted prompt" sends a report to Anthropic, and a preview line "⏺ <description> ⎿ $ <command>" sits above a shell card.
- **SDK route:** an allow result has no field for a note, and there is no form for the report.
- **How sure:** observed in one route (terminal). A note on "Yes" was not tried.

**T14. Plan approval in the terminal offers more than approve or reject.**
- **Terminal:** "1. Yes, and use auto mode", "shift+tab to approve with this feedback", "ctrl+g to edit in Vim · plans/<name>.md", "/plan to preview", the boxed rejected plan, and the plan's changes in the detailed view (P13).
- **SDK route:** the request carries only `plan` and `planFilePath`. None of these extras was tried through the SDK.
- **How sure:** observed in one route (terminal).

**T15. Questions in the terminal offer a free answer and a way to talk instead of choosing.**
- **Terminal:** the header chip "☐ Fruit", "4. Type something." and "5. Chat about this" (P8).
- **SDK route:** the header arrives as `header`. `system/init.capabilities` lists `ask_user_question_unanswered_v1`. Neither extra was tried through the SDK (N3).
- **How sure:** observed in one route (terminal).

**T16. Many built-in terminal commands go unmentioned in the spec; through the SDK some are listed and most are not.**
- **Terminal:** `/help` lists 113 built-in commands. Among those the spec does not mention: `/btw` "Ask a side question without interrupting Claude", `/goal` "Set a goal Claude checks before stopping", `/subtask` "Send a subagent off with your full context; its result comes back here", `/add-dir` "Add a working directory", `/cd` "Move this session to a new working directory", `/restart` "Restart Claude Code and keep this session", `/export` "Export this session to a file or clipboard", `/output-style` "List output styles or switch to one", `/focus` "Toggle focus view: just your prompt, summary, and response", `/fast` "Toggle fast mode (Opus 5.5)", `/advisor` "Let Claude consult a stronger model at key moments", `/reload-skills` "Pick up skills added or changed on disk during this session", `/release-notes`, `/status`, `/sandbox`, `/ide`, and commands for the account, Anthropic's other products or the terminal itself (`/access`, `/upgrade`, `/usage-credits`, `/rate-limit-options`, `/passes`, `/stickers`, `/mobile`, `/radio`, `/powerup`, `/bug`, `/feedback`, `/desktop`, `/install-slack-app`, `/remote-env`, `/artifacts`, `/slides`, `/whiteboard`, `/scroll-speed`, `/terminal-setup`, `/tui`, `/keybindings`, `/theme`, `/color`, `/statusline`).
- **SDK route:** of these, `supportedCommands()` lists `advisor`, `color`, `fast`, `focus`, `goal`, `output-style`, `reload-skills` and `usage-credits`; the others are not listed. (`/compact` and `/context` are in T7 and C16.) Related data: `initializationResult().available_output_styles` (`default`, `Proactive`, `Concise`, `Explanatory`, `Learning`) and `system/init.output_style`; `system/init.view_mode`; `initializationResult().sandbox_enabled`; `system/init.fast_mode_state: "off"` with `fast_mode_disabled_reason: "sdk_opt_in_required"`; the option `additionalDirectories` (at start only); `reloadSkills()`. Of these commands only `/color` and `/focus` were run through the SDK (W5).
- **How sure:** observed in both routes, as lists; the commands' effects were not observed.

**T17. Claude Code ships built-in plugins that change what the terminal shows.**
- **Terminal:** the "Built-in" tab of `/plugin` lists, among others, "Easel — Charts in the transcript" with its MCP server `easel`, "Spinner tips", "Spinner verbs", "Tab title mark", "Terminal progress — The busy bar while Claude works", "Keep awake — No sleep while Claude works", "You should know — Notes on what you might miss" and "Privacy — Blocks your email as a client ID".
- **SDK route:** the `easel` server did not appear (L7). Whether "Keep awake" acts in SDK runs was not checked.
- **How sure:** observed in one route (terminal).

## Claims made during the check that were not observed

These statements were made during the check but are not backed by any capture or log. They are recorded here so that nobody builds on them.

**N1. A `system/session_state_changed` message that tells a running Session from an idle one.** Not observed: it is declared in `sdk.d.ts`, but it arrived in none of the SDK runs. The end of a turn was marked by `result` (S14).

**N2. A deny with `interrupt: true` ends the SDK's message stream with an error.** Not observed as Claude Code's behaviour. The one error seen ("Claude Code returned an error result: [ede_diagnostic] …") came after the check's own runner had closed its input. With the input left open, the stream went on and the next prompt was answered (P5).

**N3. A free-text answer to a question can be returned through the SDK as the answer string.** Not observed: no run tried it (P8).

**N4. Claude Code itself shows the context percentage in a status row.** Not observed: the row "… Context: <n>%" came from the user's own status-line script and was absent when the user's settings were not loaded (T2).

**N5. A memory figure for the terminal's own `claude` process.** Not observed: no measurement of it was kept. The SDK figures are in S11.

**N6. Claude Code deletes transcripts after 30 days by default.** Not observed: this comes from the settings schema in `sdk.d.ts` (`cleanupPeriodDays`, "default: 30"). No run waited for or triggered a cleanup.

**N7. Claude Code refuses a foreground `sleep` on the SDK route as it does in the terminal.** Not observed: only terminal runs hit the block (T10), and no SDK run asked for a `sleep`.

## What was not checked

- Parts of the spec that concern only DM Bench: Project stories 1, 2, 4, 6 and 7, the groups "The app" and "Keeping the door open", and the decisions on the Bench's shape, the Harness module, local storage and the platform. There was nothing in Claude Code to run. A Client detaching and reattaching is DM Bench's own behaviour; the SDK's `reinitialize()` and `pending_permission_requests` were not tried.
- A git repository as the working folder: all scratch folders were without git.
- Other routes: the Python Agent SDK; `claude -p` with the undocumented control protocol; `--permission-prompt-tool` with an MCP tool; `--permission-prompts`; bare mode (`--bare`); the ACP adapter; `claude mcp serve`.
- Session calls and options: `forkSession`, `resumeSessionAt`, the `sessionId` option, `persistSession: false`, `SessionStore`, `deleteSession()`, `archiveSession()`, `claude purge`.
- Checkpoints and rewind: `enableFileCheckpointing`, `rewindFiles()`, `/rewind`, `/branch`, `/fork`.
- Long Sessions: compaction, memory growth, transcript cleanup.
- API retries, rate-limit warnings and rejections: they could not be provoked.
- The clipboard: pasting an image with ctrl+v, `/copy`, copying a single code block.
- SDK features not exercised: hook events beyond `SessionStart` (`includeHookEvents`), `promptSuggestions`, the usage report (`SDKUsageReport`), `backgroundTasks()`, `stopTask()`, Ultracode (`applyFlagSettings({ultracode})`), turning fast mode on, shell mode (`!`) and `/btw`.
- Stopping: `interrupt()` during a text-only answer, `interrupt()` before `close()`, and what `interrupt()` or `close()` do to background tasks.
- Waiting longer than three minutes, and leaving a question (rather than a permission request) unanswered.
- The terminal's untested answers and their SDK forms: "Yes, and use auto mode" on a plan, "approve with this feedback", editing the plan, "Tab to amend" on "Yes", "Type something", "Chat about this".
- Plan mode entered by Claude itself (`EnterPlanMode`).
- How the SDK route could hold back a folder's hooks or `.mcp.json` servers until the user agrees (`settingSources`, `strictMcpConfig`, `enabledMcpjsonServers`), and what "always allow access to <folder> from this project" stores outside the folder.
- Bringing the missing built-in MCP servers into the SDK route through options such as `mcpServers`; the `plugins` option; a user-level `CLAUDE.md`.
- Messaging a running subagent through the SDK, and why the terminal backgrounded a subagent that the SDK route kept in the foreground.
- Todo tools on Models other than Opus 5.5.
- An older Claude Code with a real login: 2.1.222 was started only in an empty config folder.
- Pressing Enter ("save") in the `/model` and `/effort` pickers, answering the API-key dialog, and finishing the sign-in flow, because each changes the user's own settings or account state.
- Whether "Keep awake", the terminal progress bar, Easel charts or a user's `Notification` hook act on the SDK route.
- SDK-hosted Remote Control: `initializationResult()` reports `remote_control_available` and related fields; turning it on was not tried.
- Several Sessions at once in the terminal.
- Anthropic's terms: a legal question that no run can settle.

Open choices that follow from these observations are tracked on [issue 1](https://github.com/DanielMulec/dm_bench/issues/1).
