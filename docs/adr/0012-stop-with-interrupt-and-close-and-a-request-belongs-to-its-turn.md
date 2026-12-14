# The Host stops Claude Code with `interrupt` and `close`, and a permission request belongs to its turn

The Host stops a turn with the SDK's `interrupt` and ends a Claude Code process with the SDK's `close`. It never stops Claude Code through the abort signal, the SDK's option to cancel a query from outside. The Host's own code never kills the process outright; the SDK's `close` itself can end in a kill (see "What the SDK's `close` does" below). The Host treats a Session as stopped only after the process has ended. It learns that a process has ended from the process's own exit, which means starting `claude` through the SDK's `spawnClaudeCodeProcess` option (ticket 4, #27).

What the Host does when a stop is not confirmed in time was the question that the first Host ticket (#26) had to find out first, and Daniel decided it on 14 December 2026. When `interrupt` fails or is not confirmed within its time limit, the Host does not close the process by itself. The Session shows "stop not confirmed" and takes no prompt, and an item says in plain words that Claude Code did not confirm the stop and may still be running. If the turn ends late after all, the Session is ready again. While the stop is not confirmed, a second Stop closes the process. A second Stop while an interrupt or a close is under way joins it and gets the same answer when it ends; when the Harness refuses a close at once, the Session is "stop not confirmed" at once, without waiting for the time limit. When a close is not confirmed within its time limit either, the Session stays "stop not confirmed", and a further Stop asks the process to close once more. When the Host itself stops, it closes each process without interrupting a running turn first, and its report names every Session whose process is still not confirmed ended when the report is made. A process whose output the Host cannot even begin to read is never taken as ended: the Host asks it to close, the Session cannot go on, and the report of the Host's stop names it. The time limits are 10 s for a turn's stop and 8 s for a process's close. They are first values, which the stop ticket (#42) and the ticket of the app's quit (#53) check against the real Claude Code.

Every permission request belongs to the turn that asked for it. When Claude Code withdraws a request, the Host drops it and its card disappears. A request that arrives when no turn is running, or after a stop has begun, is refused at once and is never shown. An answer to a request never sets a Session to running by itself.

Daniel agreed to the stop with `interrupt` and `close` and to the rule for requests on 12 December 2026. Claude Code can ask in the moment after a stop. After `interrupt` the SDK does not drop such a request; it does so only after `close` or `return`. So the Host itself must tie each request to its turn. In a test Host from the spike, a request that arrived after a stop was never cancelled. Answering it set the idle Session to running with no turn behind it, and the Session was stuck until the Host restarted. Filling the Host's lifecycle as a table found this defect; the tests and a model checker had missed it.

## What the SDK's `close` does

This was read in Agent SDK 0.3.337 and not run, and Daniel agreed on 14 December 2026 to record it here. `close()` ends the input of the `claude` process and sends SIGTERM after 2 s if the process still lives, and SIGKILL 5 s later. SIGTERM asks a process to end; SIGKILL is an order it cannot refuse. Both go to that process only and not to what it started. `close()` returns nothing, and the SDK's own wait for the exit gives up after 2 s. These timers run in the Host's own process, so the SIGKILL comes only while the Host lives; when the Host's process exits, the SDK's exit hook sends SIGTERM to every `claude` it started, and nothing more. So "never kills the process outright" holds for the Host's own code, and the Host learns of an end only from the process's own exit.

## What was measured

A probe ran on Daniel's Mac on 12 December 2026, with Agent SDK 0.3.346 and Claude Code 2.1.346, on Haiku 5.5 and with the Write tool only, in 214 runs.

- A stop that came between Claude Code's tool call and its permission request did not prevent the request: it arrived in 22 of 22 runs with `interrupt` and in 21 of 21 runs with the abort signal. With `close`, or with `return` (what a `break` out of the message loop does), it reached the Host in none of the 24 runs stopped at that same moment, and in 0 of 86 runs over all four moments at which the test stopped: the SDK dropped it.
- After `interrupt`, the late request arrived 3 to 18 ms after the call. Claude Code then withdrew it: its signal aborted 0 to 2 ms after the request arrived.
- After an abort, the late request arrived 2 to 17 ms later, and Claude Code never withdrew it. Its signal aborted only 1,988 to 2,000 ms after it arrived. The SDK kept delivering messages for about 2 s, and the process exited about 2.5 s after the abort.
- No request of an old turn arrived in the next turn (0 of 64 runs). A late answer to the old turn's request changed nothing.

The check of 6 December 2026 (Claude Code 2.1.337, Agent SDK 0.3.337) adds three facts. `interrupt` ended a running shell command, and the Session stayed usable with its context. `close` during a long shell command ended Claude Code and the command within three seconds. After the `claude` process was killed outright, the shell command it had started kept running until it was ended by hand.

## Considered options

- **Stop a turn with `close` as well.** The probe's report recommended it, because after `close` no late request reached the Host. It loses because `interrupt` is the stop that was observed to end a shell command and keep the Session usable, and what `close` does to background tasks is not established. With `interrupt`, the late request is real, and the rule "a request belongs to its turn" handles it.
- **A Host that goes from `interrupt` to `close` by itself when a stop is not confirmed in time.** It loses for two reasons. `close` ends the process and with it what the process is running: in the check of 6 December a shell command ended with it, and what happens to background tasks is not established. The user asked to stop a turn, not to end the process. And a slow interrupt would get no chance.
- **The abort signal.** A late request looks live for about two seconds, and Claude Code does not withdraw it.
- **Killing the process outright.** A shell command that Claude Code started keeps running on its own.
- **`return` on the message loop.** T3 Code's source says that it "queues behind a pending CLI read and deadlocks interruption". In the probe it returned only when the loop ended, about 2 s after the call.
- **Relying on the SDK's own guard.** It covers `close` and not `interrupt`, and it was seen in one SDK version only. The Host's rule holds for any Harness, also for the stand-in of the tests and for a later Harness without such a guard.

T3 Code drops a withdrawn request, refuses a request when no turn is running, and always calls `close` after `interrupt`. Orca drops a withdrawn request, has no refusal for a request without a turn, and ends the process without the SDK's `close`. When a user's stop of a turn is not confirmed in time, T3 Code has already closed the process by itself and goes no further: the turn stays open, and a "Force stop" button is offered. The Host stops one step earlier: it does not close by itself, and a second Stop asks for the close. Orca goes on by itself, up to a kill of the process tree, and when it still cannot prove the exit it keeps the Session and reports no end. All of this was read, not run: the path of a stop that is not confirmed was observed in neither app.

## Consequences

- The Host listens to the signal of each request. When it aborts, the request leaves the list and the Clients are told.
- A check holds that the abort signal is never handed to the SDK.
- The lifecycle table keeps four outcomes apart: a turn is interrupted and the Session is ready for a prompt; a process is closing; a process is confirmed ended; a stop failed or its time limit passed. An end that is not confirmed is never reported as a successful stop. The cells, also those for a stop that is not confirmed in time, are in `docs/host-lifecycle.md`.
- The stand-in of the stress test asks for a permission after a stop.
- Not known: late requests from Bash, from Claude's questions, from MCP tools and from subagents, and several requests at once. What `interrupt` and `close` do to background tasks, and `interrupt` followed by `close`, are not established.
- The SDK and Claude Code change almost daily. The permission-card ticket and the stop ticket check these facts again.

The research behind this is in `docs/research/host-verification.md`, `docs/research/claude-code-terminal-check.md`, findings Q1, Q2, Q5 and Q6, and, for what the SDK's `close` does and how T3 Code and Orca handle a stop that is not confirmed, `docs/research/first-host-prior-art.md`.
