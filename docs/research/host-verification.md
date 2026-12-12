# Host verification: a state table, property tests and a TLA+ model, tried on the spike's Host

> **Note from the session that read the Milestone 1 spec with Daniel (12 December 2026).** Daniel asked a second session what formal verification is and whether the plan has any. It has none: the strict type check proves only shallow facts, and every other check tests examples or style. That session started three probes, each run by an `investigator`, in `~/Projekte/dm_bench-check/stack/verification-probe/` on Daniel's Mac. Their three reports follow this note in full. Only their heading levels were changed. Paths such as `plain/…`, `eval/…` and `tla/…` point into scratch folders on that Mac, and the spike's code is described in `effect-spike.md`.
>
> **The three defects.** All are in the spike's Host in plain TypeScript, a prototype. The Bench has no Host code yet.
> - **A:** a Client that connects in the few milliseconds while `stop()` runs is accepted and never closed, and `stop()` hangs.
> - **B:** when the Harness factory throws, the Host process dies with an unhandled rejection.
> - **C, new in this probe:** a permission request that arrives after a Session was stopped is never cancelled. Answering it sets the idle Session to running with no turn behind it, and the Session is stuck until the Host restarts. It is also in the copy that fixed A and B. The spike's Effect version refuses the late request (run by the second session, not rechecked by this one).
>
> **What found what.**
> - **The spike's random stress run** found A in 1 of 21 rounds.
> - **A table of every state against every event** found C. It shows A only when the stop phases are split the way the code waits.
> - **Property tests with fast-check** found A in 10 of 10 seeds, through the Client WebSocket and the substituted Harness alone, with no hook inside the Host. They found B only because a throwing factory was put into the generator. They could not reach C, because their fake Harness never asks late. They do not control socket timing.
> - **A TLA+ model checked with TLC** found A in about one second, every time. It found B only because B was written into the model. It missed C, because one guard of the model had ruled the late request out, and found it once the guard was lifted.
> - **The real Claude Code** (Agent SDK 0.3.346, Claude Code 2.1.346) does ask late: with `interrupt()` and with the abort signal in every run in which the stop came just before Claude Code asked, and never after `close()`.
>
> **Rechecked by this session on the same day.**
> - TLC: `HostPlain` breaks the liveness property (5,742 distinct states, 1.1 s); `HostFixed` is clean (5,482 states); `HostVariantC` breaks an invariant. The run with 3 Clients, 3 Sessions and 3 prompts was not repeated.
> - `late-ask.ts` on three plain copies, the fixed one among them: the stuck Session each time.
> - The SDK probe, 5 runs with the stop at the `tool_use` message: `interrupt` 2 of 2 late requests, abort 1 of 1, `close` 0 of 2.
> - fast-check, two seeds the probe had not used (201 and 202): A found after 38 and 43 runs; the fixed copy passed both properties on both seeds; Oxlint 0 problems in the test folder.
>
> **Decided with Daniel on 12 December 2026, and applied to the Milestone 1 spec (issue 1) and to `CODING_STANDARDS.md`.**
> - The first Host ticket writes the Host's lifecycle as a table before the code.
> - The required stress test is written with fast-check and acts only as a Client and as the stand-in for Claude Code.
> - The stress test has a stand-in of its own that fails and acts out of order on purpose.
> - A permission request belongs to its turn: a withdrawn request is dropped, a request without a running turn is refused at once, and an answer never sets a Session to running by itself.
> - The Host never stops Claude Code through the abort signal.
>
> **Not taken into Milestone 1.**
> - **A TLA+ model.** Generated sequences reach A in the real code through the seams the tests already have, and a test in TypeScript cannot drift from the code. A model adds Java and a second language. The question is noted for the step in which Sessions keep running after the Bench quits (issue 20), where the Host's lifecycle gets harder.
> - **StrykerJS as a required check.** The first Host ticket measures it on the Host package and brings Daniel the time and the score.
>
> **Where this session differs from a report.**
> - The SDK report's first conclusion is to stop with `close()`. The spec keeps `interrupt()` for stopping a turn: the check of 6 December observed that it ends a running shell command and leaves the Session usable, and what `close()` does to background tasks is not established (`claude-code-terminal-check.md`). That makes the late request real for the Bench's own stop.
> - The SDK report says its 214 transcripts are left in `~/.claude/projects`. They were deleted afterwards.
> - The fast-check report answers a note that gave 11 December as the date of fast-check 4.11.0. The note was this session's mistake; the report's date, 21 November, is the registry's.
>
> **Not known.** Late requests from Bash, from Claude's questions, from MCP tools and from subagents, and several requests at once, were not tried. A race with a much narrower window than A's could pass the property tests. The SDK's guard after `close()` was seen in one version only.

## Probe: does a small TLA+ model find the Effect spike's two Host defects, and what does it cost?

### Verdict

1. **Defect A (stop() hangs on a late Client): found.** TLC checked the property "once stop() is called, it resolves" and returned a counterexample (an example run that breaks the property) in under 1 s, from 5,742 states. The model also finds A when a Client's connect is drawn as one step, as a designer would draw it. It finds A only if the model keeps the code's order of the stop steps.
2. **Defect B (factory throws, process dies): found, but only because I wrote it in.** To get B, the model must already say "this call sits outside the `try`, and an unhandled rejection ends Node". After that, TLC needs 4 steps to show it. A design-level model would not have contained B.
3. **The fixed model is clean.** With the two fixes of `plain-fixed`, every property holds, including the liveness ones (properties that say something good must eventually happen). Tried at 2/2/2 (Clients/Sessions/prompts) and up to 3/3/3: 1.86 million states in 2 min 25 s.
4. **Cost:** about 190 lines of TLA+ without comments, written and checked in about 15 minutes of agent time (about 20 with this report). Setup was one `brew install openjdk` (72 s) and one jar. Nothing keeps the model in step with the code automatically.
5. **Recommendation for DM Bench:** write one small model of the Host's lifecycle (shutdown, Session stop, attach, pending requests, Harness start) before the first Host ticket. Treat it as a design check. Turn its counterexamples into stress-test scenarios. Do not count on it for exception and promise-handling bugs: lint and the failure-injecting stress test stay the guard for those.

### Terms used

- **TLA+**: a language for describing a system as states and steps. **TLC** is its model checker: it visits every reachable state of a small instance and checks properties in each one.
- **State**: the values of all variables at one moment. **Action** (or step): a rule that says how one state may turn into the next.
- **Invariant**: a property that must hold in every reachable state ("no Client is open after stop() resolved").
- **Liveness property**: a property that says something must happen eventually ("stop() resolves"). Written `P ~> Q` ("whenever P, later Q").
- **Fairness**: a promise that a step that stays possible will eventually be taken. Without it, "nothing ever happens" is always a valid run, and liveness properties fail trivially. **Weak fairness** (`WF`) is the usual form.
- **Stuttering**: a step in which nothing changes. A liveness counterexample ends in stuttering, which means "from here on nothing that matters ever happens".
- **PlusCal**: a pseudo-code language that is translated to TLA+. I did not use it (see Cost).

### Tools (step 1)

- **Observed:** `java -version` failed at the start ("Unable to locate a Java Runtime").
- **Observed:** `brew install openjdk` took 72 s and installed **OpenJDK 27.0.1.1** (Homebrew build, keg-only, at `/opt/homebrew/opt/openjdk/bin/java`). "Keg-only" means Homebrew did not link it: `java -version` on the PATH still fails after the install. Log: `brew-install.log`.
- **Observed:** the GitHub releases API lists `v1.7.4` (2024-08-05) as the latest stable release; `v1.8.0` (2026-12-11) and `rolling` are marked pre-release. I used **tla2tools.jar v1.7.4**, which reports `TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)`. SHA-256 `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`. Saved at `tools/tla2tools.jar`.
- **Observed:** TLC runs from the command line. `./tlc.sh <Module> <config>` wraps `java -XX:+UseParallelGC -cp tools/tla2tools.jar tlc2.TLC -workers auto -metadir states/... -config <config>.cfg <Module>.tla` and saves each output under `runs/`.
- **Read / Inferred, not tried:** the VS Code TLA+ extension adds syntax help, PlusCal translation and a trace viewer. That helps a person read traces; an agent does not need it. Apalache is a second model checker that works symbolically and needs type annotations; its docs call its liveness checking a translation to safety (https://apalache-mc.org/docs/apalache/features.html). This model is small and TLC handles it in seconds, so Apalache would not change the outcome.

### The model (step 2)

Files: `HostPlain.tla` (the code as it is), `HostFixed.tla` (as `eval/plain-fixed`), configs `*.cfg`.

**Read:** I read `plain/src/host.ts`, `server.ts`, `connection.ts`, `session.ts`, `session-channel.ts`, `main.ts`, `permission-requests.ts` and the fake Harness, and `diff -ru plain/src eval/plain-fixed/src`.

**One model step = one stretch of JavaScript that Node runs without letting I/O in.** That is a handler up to its first real wait, or a chain of promise continuations that runs to its end. This choice of granularity is the main modelling decision. Each action carries a comment with the file and line it mirrors.

What the model has:

- **Host:** `alive` (FALSE once Node has ended the process), `stopping` (`host.ts:17`), the phase of `main.ts stop()` (`serving` → `sessions` → `connections` → `server` → `done`), `listening`, and the `snapshot` of connections that `server close()` copies (`server.ts:83`).
- **Each Client:** `none` → `tcp` (socket accepted, upgrade not yet handled) → `open` → `closing` (the Host sent a close) → `closed`. A Client may leave at any time, and may also never leave.
- **Each Session:** state (`idle`/`running`/`waitingForUser`), queued prompts, the stop controller's `aborted` flag, a pending permission request, and its Harness instance (`none`/`live`/`closing`).
- **The Harness instance:** may ask for a permission, finish its turn, throw from its iterator (SPEC R8.1), or end after `close()`. When `FactoryCanThrow` is TRUE, the factory call may throw.
- **Requests:** `sendPrompt`, `answerPermission`, `stopSession`. Each is refused once `stopping` is set (`host.ts:37`).
- **`stop()` in the code's order:** set `stopping` and abort every busy Session → wait until every turn has settled → copy the open connections and close each one → close the ws server and stop listening → wait for the HTTP server's `close` event → close the store.
- **Fairness** only on the Host's own steps: the stop phases, handling an upgrade, completing a close the Host started, and a closed instance's iterator ending. Clients and the Harness get no fairness: they may do nothing forever.

Left out, on purpose: in-flight requests that `connection.close()` waits for (requests are one step each), event numbering and the store, attach/snapshot, the HTTP-level token and Origin checks, and the `interrupt()` route.

**Where my knowledge of the defects shaped the model (honest list):**
- The `tcp` state between TCP accept and the upgrade. I added it because I knew A happens in that gap. The variant experiment below shows that A is also found without it.
- The factory-throw branch, and the rule that a throw there sets `alive` to FALSE. Both come straight from reading defect B. SPEC.md does not mention a throwing factory; it only covers an iterator that throws (R8.1).
- `EveryOpenConnectionIsBeingClosed` is an invariant I wrote knowing A. The properties below that come from SPEC.md are separate from it.

### Properties (step 3)

From SPEC.md, as a designer would write them:

| Name | Kind | Says | From |
|---|---|---|---|
| `HostAlive` | invariant | the Host process never dies | R8.2, R8.3 |
| `IdleMeansNoInstance` | invariant | an idle Session holds no Harness instance | R4.4 |
| `PendingNeedsInstance` | invariant | a request is pending only while an instance waits on it | R5.1 |
| `StoppedMeansAllClosed` | invariant | once stop() resolved: no Client, no instance open, not listening | R1.4 |
| `PendingSurvivesClientLeaving` | action property | a Client leaving changes no pending request | R5.2 |
| `StopCompletes` | liveness | once stop() is called, it resolves | R1.4 |
| `SessionStopCompletes` | liveness | an instance told to close does finish | R6.1 |

Written knowing defect A: `EveryOpenConnectionIsBeingClosed`: once server close() has started, no connection is open that it is not closing.

**Observed, a mistake of mine that TLC caught:** my first `SessionStopCompletes` said "an aborted Session eventually has no instance". TLC rejected it on the fixed model with a 15-step run: a prompt sent during a stop starts a fresh turn (`session.ts:117`), which SPEC R6.2 allows. So the property was wrong, not the code. I narrowed it to "an instance told to close finishes". It took about 3 minutes to find from the trace.

### Results (step 4)

All on this Mac, 10 workers. TLC's own time is "00s" (under 1 s) unless given.

#### Defect B: found, in 4 steps (Observed)

`./tlc.sh HostPlain safety` (2 Clients, 2 Sessions, 2 prompts, factory may throw) printed `Error: Invariant HostAlive is violated.` after 103 distinct states:

1. Client c1 opens a TCP connection.
2. Its upgrade is accepted.
3. c1 sends a prompt to the idle Session s1. `#runTurns` starts at once and calls the factory, which throws. The throw sits above the `try`. It rejects the promise that `#turns` holds, nobody awaits that promise, and Node ends the process.
4. `alive = FALSE`.

**Observed, the real code agrees:** `node stress/factory-throws.ts ../plain <scratch>` printed `Error: factory failed` and `process exit code 1`. The same probe on `plain-fixed` printed `harnessError:harness_failed, stateChanged:idle`, then a working second prompt, and `process exit code 0`.

#### Defect A: found (Observed)

`./tlc.sh HostPlain liveness` (factory does not throw, so a crash cannot hide a hang) explored 5,742 distinct states and printed `Error: Temporal properties were violated.` The trace, in plain words:

1. Client c2 connects, sends a prompt; Session s2 runs a turn. c2 then leaves.
2. Someone calls `stop()`. `stopping` is set, s2's turn is aborted, and its instance is told to close.
3. While that turn is still closing (the "~3 ms"), Client c1 opens a TCP connection. Its upgrade is not handled yet.
4. s2's iterator ends; the turn settles.
5. `server close()` starts and copies the open connections. c1 is not open yet, so the copy is empty.
6. c1's upgrade is handled now and accepted: the plain upgrade handler has no check for a stopping server.
7. The empty copy is "all closed", so the server stops listening.
8. Stuttering: the HTTP server waits for c1's socket, and c1 never leaves. `stop()` never resolves.

The safety form, `./tlc.sh HostPlain shutdown-invariant`, fails in 5 steps after 96 distinct states: stop starts, server close starts, a Client connects, it is accepted.

The traces differ between runs (multi-worker search finds a different shortest example each time); I saw a shorter 8-step version on the first run. Each one is the same story: accepted after the copy, never closed.

**Observed, the real code agrees:** `node stress/late-connect.ts ../plain <scratch> 0` printed `"stop":"not resolved after 8 s","lateOpened":1,"lateStillOpenAtEnd":1`, and stop resolved right after the late Client left (`"afterLateClientsLeft":8010.78`). With delays of 1 and 2 ms it did not hang (`"lateOpened":0`). That is the timing dependence the report's note describes. `plain-fixed` with delays 0, 1, 2: stop resolved in under 2 ms each time.

**Observed, the `tcp` state matches Node:** `node node-check/upgrade-after-close.mjs partial` shows that a Node HTTP server that has stopped listening still hands an upgrade request on an already-open socket to its `upgrade` handler (`upgrade handled after close(): true`), and its `close` event then waits (`"not yet"` after 500 ms). With `idle` (no request bytes sent before `close()`), Node resets the socket at once (`ECONNRESET`, server closed after 1 ms). So the real gap is "request already started". The model's `tcp` state is broader than that: it over-approximates (allows more runs than the real code), which can only add false alarms, not hide a bug.

#### The variant experiment: how much of A depends on modelling detail (Observed)

`HostVariantsA.tla` is HostPlain with two switches. `AtomicConnect`: a Client connects in one step, a design-level picture. `ListenFirst`: server close stops listening before it copies and closes the connections, an order a designer might pick instead. Liveness check of `StopCompletes`:

| Connect drawn as | Stop order | TLC result |
|---|---|---|
| one step (design level) | code's order | **A found** (3,996 states) |
| one step (design level) | listen first | **clean** (3,740 states) |
| TCP, then upgrade | code's order | **A found** (5,742 states) |
| TCP, then upgrade | listen first | **A found** (5,742 states) |

**Inferred:** a design model finds A only if its stop order is the code's order. A designer who picked "stop listening first" and drew connect as one step would get a clean result, while the code built on that design would still hang through the TCP-to-upgrade gap. The node-check above showed that gap is real in Node. The fix that covers every row is the one `plain-fixed` made: refuse upgrades once close has started. A model is only as good as its picture of the platform.

#### Fixed model: clean (Observed)

`./tlc.sh HostFixed all` (factory may throw; every invariant and property above, including `EveryOpenConnectionIsBeingClosed`): `Model checking completed. No error has been found.` 5,482 distinct states, under 1 s.

Larger instances, same config:

| Clients/Sessions/prompts | distinct states | time |
|---|---|---|
| 3/2/3 | 73,064 | 3 s |
| 3/3/2 | 340,860 | 22 s |
| 3/3/3 | 1,859,618 | 2 min 25 s |

**Observed, the clean result is not empty:** `Witness.tla` extends HostFixed with claims that should be false. TLC broke each one: stop() does reach `done`, including after 4 prompts and 2 Clients; a Session does reach `waitingForUser`. So the fixed model does real work and passes.

The model diff from plain to fixed is 53 changed lines, but most of them are bookkeeping. The logic is 4 changes: one new variable, the upgrade refusal, setting the flag when close starts, and the factory-throw branch. The other lines add the new variable to each action's "unchanged" list. The code diff was about 14 lines.

### Assessment (step 5)

**Defect B is a code-level bug.** **Inferred:** at design level, "creating a Harness can fail" is a natural step to model, and a designer would draw its failure branch the way they intend it: report `harness_failed`, go idle. The model then passes. The bug is that the code does not do what that branch says, because one call sits above the `try` and the resulting promise has no owner. A model cannot see the position of a `try` unless it is written from the code at that level, and an agent who reads the code that closely sees the bug without TLC. The useful thing modelling does for B is a habit: it makes you list each external call and ask "what if this fails?". The failure-injecting stress test does the same, and it found B in the spike. Note that the report says lint did not catch B either (`this.#turns = this.#runTurns()` counts as handled).

**Defect A is a design-level bug.** **Inferred:** it is an ordering race between shutdown steps and arriving Clients. TLC explores every interleaving, so it finds the race as long as the model lets Clients arrive during stop, and does not quietly forbid it. The designer does not have to think of the race. A came from a liveness property straight out of SPEC R1.4. Two cautions: the model must keep the code's stop order, and it must know the platform's gap between TCP accept and upgrade (variant table above). The stress test found A only some of the time (6 of 11 tries in the report; 1 of 3 here). TLC finds it every time and prints a step list that can be scripted into a deterministic test.

**Milestone 1 bugs, by kind (Inferred):**

- **Shutdown and quitting: strong fit.** Ordering of stop phases against arrivals, stop while a turn waits for permission, and stop while a Harness is still starting. The real SDK starts a process, so "starting" is a real state; this probe's fake has no such state. All of these are interleaving questions with a liveness answer ("stop finishes", "no Claude Code process outlives the Host").
- **Pending request survives detach/reattach: good fit, cheap.** Here `PendingSurvivesClientLeaving` holds trivially, because the code keeps requests per Session. A model catches the design mistake of keeping them per connection. It also catches "answered twice" (R5.4) and "answer races with stop".
- **Attach/reattach without gap or repeat: fit, if the snapshot becomes asynchronous.** In the spike, snapshot and subscribe happen in one synchronous step, so no race exists to find. If M1 reads the snapshot from SQLite asynchronously, or batches events, a model with sequence numbers would check "no event lost or repeated across attach". Off-by-one errors in the sequence arithmetic itself are code bugs: tests find them.
- **One place for background work: poor fit.** This rule is about code structure: every promise is started and owned in one place. A model can check the design of that owner ("every task is awaited by stop; a failed task is reported"). It cannot check that the code puts every promise there, and B shows that the code is where the breach happens. Lint, review and the stress test remain the guard.
- **Not covered at all:** types and schemas, JavaScript exception paths, real Claude Code behaviour (what the SDK does on close or on a crash has to be established by running it), and performance.

### Cost (step 6)

- **Lines:** `HostPlain.tla` 273 lines, of which about 188 are not comments or blank. Properties are about 25 of them. `HostFixed.tla` 278. Configs are 8 to 11 lines each.
- **Time:** **Observed:** the work ran from 11:02 to about 11:20 on this Mac, report included. That covers about 5 minutes reading the code, 72 s of JDK install (in parallel with the reading), about 5 minutes writing the first model, and seconds per TLC run. The rest was the variant and witness checks, the Node check, re-running the spike probes, and this report. TLC parsed the first model with no errors. My only modelling error was the one property above. A config typo of mine (a trailing comma) made TLC stop with a clear message.
- **Learning curve for an agent (Inferred):** the syntax costs an agent little. The hard parts are choices that no tool checks: which code stretch is one step (Node's event loop), which steps get fairness, and phrasing properties so they are not wrong (as mine was once). For a person who is new to TLA+, reading a trace takes practice, and writing liveness properties takes longer. Daniel would mostly read the plain-words trace and the properties table, not the TLA+.
- **TLA+ directly vs PlusCal (Inferred):** in plain TLA+, adding one variable touches the "unchanged" list of every action. That is why the fix diff has 53 lines for 4 logic changes. PlusCal writes those lists for you and maps `await` points to labels. For a model that grows with the Host, PlusCal is probably cheaper to keep.
- **Keeping the model in step with the code.** Nothing checks it today. Options, cheapest first:
  1. Each action names the file and line it mirrors, as these do. A PR that changes a mirrored function updates the model or says why not. This relies on review.
  2. CI runs TLC on every change to the model. It takes seconds, but it only checks the model, not the code.
  3. Turn each counterexample TLC has ever found into a deterministic stress-test scenario. The A trace becomes "connect a Client after the connection copy, before the server stops listening". This checks the code against the model's worst cases.
  4. Trace validation: the Host writes its lifecycle steps to a log during the stress test, and TLC checks that each logged run is a run the model allows. This is the only automatic code-to-model check I know of. It is an established technique (Cirstea, Kuppe, Loillier, Merz, SEFM 2024, https://arxiv.org/abs/2404.16075; **Read**, not tried here). It costs an event log in the Host and a mapping script.

### Residual risks

- I knew both defects before I wrote the model. A designer without that knowledge might have left out the `tcp` gap (A is then found only with the code's stop order) and would very likely have left out the throwing factory (B not found).
- The model's match to the code rests on my reading. No trace validation was done.
- Abstractions: requests are one step each, so in-flight requests during `connection.close()` are not modelled. The store, events, attach and the `interrupt()` route are not modelled.
- The bounds are small (2/2/2 for the plain runs; the fixed model was checked up to 3/3/3). Bugs that need more Clients or prompts would be missed. Nothing here suggests there are such bugs.
- The traces come from a multi-worker search and vary from run to run. `-workers 1` gives a repeatable trace.
- The fake Harness ends cleanly after `close()`. Real Claude Code was not run and nothing here is claimed about it.

### Files in the scratch folder

`HostPlain.tla`, `HostFixed.tla`, `HostVariantsA.tla`, `Witness.tla`, `*.cfg`, `tlc.sh`, `runs/*.txt` (every TLC output), `states/` (TLC's working files, 11 MB, safe to delete), `tools/tla2tools.jar`, `node-check/upgrade-after-close.mjs`, `brew-install.log`, `install_start`, `install_end`.

### Follow-ups

#### 1. Without a tool: the lifecycle as a table

**Read:** I filled every cell from the code of `plain/src`, not from the model. Columns are the Host's phases. `stop()` has three phases with waits between them: the code waits for turns to end, then for the copied connections to close, then for the last socket to go.

- **Serving:** `stop()` not called.
- **Stop 1:** `stopping` is set; waiting for every running turn to end (`host.ts:67-72`).
- **Stop 2:** the open connections were copied (`server.ts:83`) and are being closed; the server **still listens**.
- **Stop 3:** the server no longer listens; waiting for the HTTP server's `close` event, which comes once every socket is gone (`server.ts:88-90`).
- **Done:** the store is closed and `stop()` has resolved.

Bold cells are wrong against SPEC.md. A, B, C name the defects.

| Event | Serving | Stop 1 | Stop 2 | Stop 3 | Done |
|---|---|---|---|---|---|
| `stop()` called | sets `stopping`; busy Sessions drop their queue, cancel their request, close their instance → Stop 1 | returns at once (`main.ts:33`) | returns at once | returns at once | returns at once |
| TCP connect | accepted | accepted | accepted (still listening). Node resets it at Stop 3 if no request bytes have arrived by then | refused, not listening | refused |
| Upgrade request on an accepted socket | accepted, joins the connection set | accepted, joins the set; it will be in the copy, so it gets closed | **accepted, joins the set, not in the copy: never closed (A)** | **accepted (Node still delivers it), never closed (A)** | cannot happen: no sockets |
| `sendPrompt` | idle Session: a turn starts and the factory is called (**a throw kills the process: B**); busy Session: queued | refused, "Host is stopping" | refused | refused | no connection |
| `answerPermission` | resolves the request, state → running. **Also on an idle Session holding a stale request (C)** | refused | refused | refused | no connection |
| `stopSession` | busy: drop queue, cancel request, close instance, answer after the turn ended; idle: `{}` | refused | refused | refused | no connection |
| Harness asks | request pending, state → waitingForUser. **If the instance is already closed: a request after the cancel that nobody cancels (C)** | **same late-ask case (C); requests are refused, so nobody can answer it** | no instance exists | no instance exists | no instance exists |
| Harness finishes | instance closed; next queued prompt → factory again (**a throw kills the process: B**), otherwise idle | the closed instance ends, Session idle; the last one to end → Stop 2 | no instance | no instance | no instance |
| Harness iterator throws | `harness_failed`, cancel, drop queue, close, idle | ends the turn like "finishes" | no instance | no instance | no instance |
| Factory throws | **process dies (B)** | cannot happen: queue dropped, prompts refused | cannot happen | cannot happen | cannot happen |
| Client leaves | removed from the set and detached; pending requests stay | same | a copied one counts as closed; when every copied one is closed → Stop 3 | removed; the last socket gone → store closes → Done | no Clients |
| Close started by the Host completes | does not happen | does not happen | same as "Client leaves" | (none started here) | no Clients |

**Would a designer filling this table in, without TLC, have seen A?** **Inferred:** yes, if two conditions hold. Both are mine, and I knew A beforehand.

- **The phases must be split the way the code waits.** With one column "stopping", the upgrade cell reads "accepted; stop closes every connection", and that looks right. A shows only once there is a column for "copy taken, still listening" (Stop 2).
- **The cell in Stop 2 is not enough on its own.** It says "never closed", but the hang shows only when it is read together with the Stop 3 cell "waits for every socket". The table puts the two cells side by side. It does not follow the run from one cell to the next. TLC does that: it chains cells into runs and reports the one that never ends.

**Does it depend on having the TCP-before-upgrade row, as it did for TLC?** **Inferred:** in the code's order, no. With one "connect" row, its Stop 2 cell already reads "accepted, not in the copy", so A is visible. That matches the variant run for TLC (one-step connect, code's order: A found). In the "listen first" order, yes: Stop 2 then refuses connects, and only a separate upgrade row shows the socket that was accepted earlier and upgrades now. That matches TLC's one clean variant. The table and TLC share this blind spot: both are only as good as their picture of the platform.

**B in the table:** the cell "Factory throws" appears only if the designer adds a row for that event. Its content ("the process dies") comes only from reading the code. This is the same limit the model has.

**What filling the table found that my model had hidden: defect C (Observed).** The cell "Harness asks after its instance was closed" has to be filled. My TLA+ model had quietly ruled that step out: `HarnessAsks` requires `inst = "live"`, an assumption from the fake. So I tested it.

- **Observed in the code:** `node node-check/late-ask.ts <impl> <scratch>`. It uses a hand-made Harness that asks once for a permission inside `close()`. On both `plain` and `plain-fixed` it printed:
  - `stopSession: true`, `state after stop: idle`
  - `snapshot state: idle pendingPermissions: 1`: an idle Session lists a pending request.
  - `answerPermission ok: true state after answer: running`: the answer is accepted and the Session says it is running, with no turn behind it.
  - `after a new prompt: state running factory calls 1`: the next prompt only queues, because the Session is not idle. No turn ever starts again. The Session is stuck until the Host restarts.
- **Cause (Read):** `Session.stop()` cancels the pending requests before it closes the instance (`session.ts:94-96`). A request made after that is never cancelled, and `answerPermission` sets the state to running whatever the Session is doing (`session.ts:83-85`).
- **Observed in TLC:** `HostVariantC.tla` is HostFixed with a switch `LateAsk` that allows one ask while the instance is closing. Two invariants of the same SPEC kind as before broke at once:
  - `IdleMeansNoPending` (an idle Session has no pending request): 7 steps, 522 states.
  - `BusyMeansTurn` (a Session that says it is busy has a turn behind it): 8 steps, 1,787 states. The steps are the Node run's story: prompt, stopSession, late ask, the instance ends, answer.
  - With `LateAsk = FALSE` all of these hold (5,482 states, no error).
- **Not established:** whether real Claude Code through the SDK can call `canUseTool` after `close()` or `interrupt()`. The fake never does. This needs a run of the real CLI, which I did not do. C is real in the code, but whether it can be triggered in practice is unknown.
- **Inferred, the lesson:** a table makes you write something in every cell, including the odd ones. A model can rule a step out with a guard, and nothing points to it afterwards. TLC then checks sequences of steps, which a table cannot. Each found one thing the other missed here. Used together, the table is a cheap way to choose the model's guards honestly.

#### 2. Readability: the model in plain English

This is what a rendering for Daniel would look like. It is about a page and written to be read on a phone.

> **What the model tracks**
> - The Host: serving, or in one of the three stop phases, or done. Also whether it still listens for new connections, and whether the process is still alive.
> - Each Client: not connected, connecting (the network connection is open but the Host has not looked at it yet), connected, being closed by the Host, gone.
> - Each Session: idle, running, or waiting for an answer. Also its queued prompts, whether it has a pending permission request, and whether its Harness is live, being closed, or gone.
>
> **What can happen**
> - A Client connects, is accepted, or goes away, at any time.
> - A Client sends a prompt, answers a request, or stops a Session. Once stop() has started, the Host refuses these.
> - A Harness asks for a permission, finishes its turn, or fails. A Harness that was told to close ends.
> - Someone calls stop(). The Host then ends every running turn, copies its list of connections and closes them, stops listening, and waits until no connection is left.
> - Clients and Harnesses may also do nothing for ever. The Host's own steps always happen in the end.
>
> **What must always be true**
> - The Host process never dies.
> - An idle Session has no live Harness and no pending request.
> - When stop() has finished, no Client and no Harness is open.
> - A Client going away never removes a pending request.
>
> **What must happen in the end**
> - Once stop() is called, it finishes.
> - A Harness that was told to close does end.
>
> **The run that breaks "stop() finishes" (defect A)**
> 1. Client c2 connects and sends a prompt. Session s2 starts working. c2 goes away.
> 2. stop() is called. s2 is told to end its turn.
> 3. While s2 is still ending, Client c1 opens a network connection.
> 4. s2's turn ends.
> 5. The Host copies its list of connections and starts closing them. c1 is not on the list: the Host has not accepted it yet.
> 6. The Host now accepts c1.
> 7. Everything on the list is closed, so the Host stops listening.
> 8. The Host waits for every connection to go. c1 stays. stop() never finishes.

**Can that rendering be kept next to the model? Inferred:** yes, if most of it is generated and only a little is written by hand.

- **Counterexamples can be generated. Observed:** `python3 trace2english.py runs/HostPlain-liveness.txt` turns TLC's text output into numbered English steps. It uses one English sentence per action name (15 sentences, about 50 lines of Python). It produced the 11-step version of the run above:
  > 1. Client c2 opens a network connection; the Host has not yet looked at its request. … 8. All turns have ended. The Host copies its list of open connections and starts closing them. 9. The Host accepts Client c1 as a WebSocket connection. 10. Every connection on the copied list is closed. The Host stops listening for new ones. 11. From here on nothing changes, for ever: stop() never finishes.

  The steps a person would merge, such as connect plus accept, stay separate. An agent can shorten them into the 8-step story above in a minute. The script's closing line is written for the stop property and would need one sentence per liveness property.
- **The "tracks / can happen / must be true" part can be checked, not generated.** Give every action and every property in the `.tla` file a one-line English comment, as most have now, and keep the page as those lines in order. A short CI script can fail when an action or property has no English line. It cannot check that the English line is still right. That needs review, the same as for any comment.
- **Cost:** about 10 minutes to write the rendering and the script once. After that, keeping it current is a few lines per model change, plus a review that reads English, not TLA+.
- **Risk:** the English can be smoother than the model and hide a guard, as `HarnessAsks` hid C. The rendering should name such assumptions openly, for example: "A Harness that was told to close never asks again (assumed from the fake; not checked against Claude Code)."

New files from this follow-up, all in the scratch folder: `HostVariantC.tla`, `variantC*.cfg`, `trace2english.py`, `node-check/late-ask.ts`, and outputs in `runs/`. `late-ask.ts` ran against `plain` and `plain-fixed`; its temporary database was deleted. **Observed:** `find effect-spike -newer install_start` still lists no changed file.

### What I did outside the scratch folder, and what is left on the machine

- **Homebrew:** `brew install openjdk` installed `openjdk 27.0.1.1` (374 MB in `/opt/homebrew/Cellar/openjdk`, keg-only, not on the PATH) and its new dependency `icu4c@79 79.1`. It also **upgraded 15 existing Homebrew packages** as dependencies: brotli, libpng, freetype, libunistring, fontconfig, pcre2, glib, xorgproto, libx11, libxrender, cairo, harfbuzz, jpeg-turbo, lz4, little-cms2 (versions in `brew-install.log`). Homebrew auto-updated itself first. To remove: `brew uninstall openjdk && brew autoremove`. The upgrades stay.
- **Downloaded** `tla2tools.jar` v1.7.4 from GitHub into the scratch folder only.
- **Ran** the spike's own probes `eval/stress/late-connect.ts` and `eval/stress/factory-throws.ts` against `plain` and `plain-fixed`, with their database folder in `node-check/`. The scripts delete their temporary databases themselves. **Observed:** `find effect-spike -newer install_start` (excluding node_modules) lists no file, so `effect-spike/` is unchanged. The same check on `~/Projekte/dm_bench` lists no file either.
- **TLC** unpacks its standard modules (`Naturals.tla`) into the macOS temp folder while it runs; none were left there afterwards.
- **No processes left running** (`ps` shows no java/TLC). No keychain items, no system dialogs, no GUI apps used. T3 Code, Orca and the Harness CLIs were not used: they are not relevant to this probe.

## Probe: does fast-check find the Effect spike's two Host defects?

Done on 12 December 2026 on this Mac (Node 26.11.1, pnpm 10.33.1, vitest 5.1.2, TypeScript 7.0.2, Oxlint 1.97.0). Everything is in `~/Projekte/dm_bench-check/stack/verification-probe/fast-check/`. Labels: **Observed** = I ran it; **Read** = source, log or registry; **Inferred** = my conclusion.

### 1. Verdict

1. **Defect A (late Client during `stop()`): found, 10 of 10 seeds, by an aimed property.** It took 5 to 96 runs (median 26.5). A passing run takes about 65 ms; a run that hits A takes about 3.5 s, because the test waits 3 s for `stop()`. The whole search with shrinking took 15–82 s per seed. The property comes from the brief ("stop() resolves whatever happened before and during it"), so it is aimed at stop. It did not use any hook inside the Host.
2. **Defect B (Harness factory throws): found, 20 of 20 seeds, after 1 to 18 runs. This was found only because I added "factory throws" to the generator, and I added it because I knew B.** SPEC.md never mentions a factory that throws. With only SPEC's own failure (the `fail` prompt), no property could reach B.
3. **False alarms on `plain-fixed`: none.** There were 0 failures in 4,000 runs (2 properties × 10 seeds × 200 runs), plus 200 more runs with the stall variant.
4. **Cost:** 13 files with 983 lines of test code (817 without comments and blank lines). That is about the size of the Host itself (~900 lines). It took about 1.5 h of agent time. Most of that time went into three bugs in my own test code that hung runs or hid results. Type check and Oxlint (the spike's full config) end at 0 problems in `pbt/`. The vitest config file has 3 problems that cannot be fixed.
5. **Recommendation (Inferred):** use fast-check for the Milestone 1 stress test, but only for black-box lifecycle properties with the Harness behind a scheduler: stop, cleanup, staying usable after a failure. Add a short list of explicit fault injections the spec does not name (factory throws, a late Client during stop). Do not expect the scheduler to control socket timing. Pin the run-time limits (`fc.timeout`, `failOnInterrupt`) from day one.

### 2. The matrix

**What each property checks** (file `tests/pbt/lifecycle.test.ts`):
- **`stop`:** The test starts a fresh Host with 1–3 Sessions and 1–3 Clients, each connected and attached. Each Client runs a generated sequence of actions: connect, disconnect (close or TCP reset), pause 0–10 ms, prompt (`say:hello`, `ask:Bash`, `long`, `fail`), answer the oldest pending permission (allow or deny), and stopSession. An "operator" sequence pauses 0–3 times and then calls `stop()` on the Host. The Clients keep acting after that call. The Harness factory throws on the calls a generated plan names. The property checks these points:
  - (a) `stop()` resolves within 3 s.
  - (b) After stop, every Client socket is closed within 500 ms, and `liveInstances()` did not grow.
  - (c) No promise rejection went unhandled.
- **`usable`:** The same actions, without stop. Then fault injection is switched off. A fresh Client stops every Session and sends `say:ok` to each one. Each Session must run a complete turn: assistant "ok", then `stateChanged idle`. Then `stop()` must resolve, and (c) must hold.

I ran four copies. `plain` has both defects. `plain-a-only` is plain with `session.ts` from plain-fixed, so it has only A. `plain-b-only` is plain with `server.ts` from plain-fixed, so it has only B. `plain-fixed` has neither.

**Observed** (`./run-matrix.sh 200 101 10`, raw data in `logs/matrix/summary.tsv`, counterexamples in `logs/matrix-counterexamples.txt`). There were 200 runs per seed and 10 seeds (101–110). "Failed after" counts the run in which the first failure came. The time includes shrinking.

| Copy | Property | Result | Failed after (runs) | Which defect | Seconds per seed |
|---|---|---|---|---|---|
| plain | stop | 10/10 fail | 3–18 | B in 8, A in 2 (seeds 102, 107) | 4–42 |
| plain | usable | 10/10 fail | 1–12 | B in 10 | 3–8 |
| plain-a-only | stop | 10/10 fail | 44, 7, 12, 35, 34, 96, 5, 94, 19, 18 | A in 10 | 15–82 |
| plain-a-only | usable | 10/10 pass | – | – (this property does not look for A) | 15 |
| plain-b-only | stop | 10/10 fail | 3–18 | B in 10 | 5–15 |
| plain-b-only | usable | 10/10 fail | 1–12 | B in 10 | 2–7 |
| plain-fixed | stop | 10/10 pass | – | – | 12–13 |
| plain-fixed | usable | 10/10 pass | – | – | 14–15 |

**Stall variant, partial** (`PBT_STALLS=1`, `logs/matrix-stalls/`). This adds one more action: a Client stops reading its TCP socket for 0–50 ms (see section 3). Observed:
- On `plain-a-only`, `stop` failed with A in 10 of 10 seeds, after 10, 41, 6, 31, 6, 18, 10, 99, 2 and 17 runs (median 14), in 40–108 s.
- `usable` passed in 10 of 10 seeds.
- On `plain-fixed`, `stop` passed for seed 101 (200 runs).
- I killed the rest when the time ran out (`plain-fixed` stop from seed 102, and `plain-fixed` usable).
- Inferred: with 10 seeds, the stall action does not clearly speed up the search. The variant without it (v1) already reached A.

### 3. Seams: what the tests touched, and what the scheduler ordered

**Read** (my code in `tests/pbt/`). The tests use three seams and nothing inside the Host:
1. **The Client WebSocket** (`probe-client.ts`, the `ws` client). Every action goes in as a SPEC message. Results come out as responses and events.
2. **The substituted Harness factory** passed to `startHost({ harness })` (`scheduled-harness.ts`). It wraps the fake Harness, and it can throw before it creates an instance.
3. **The public `startHost` / `stop()`**, and `liveInstances()` from the fake Harness.

The stall variant also pauses the *Client's own* TCP socket, which it gets from the `upgrade` event of `ws`. That is still the Client side.

**What `fc.scheduler()` ordered (Read, and Observed in the counterexample reports):**
- the order in which the Clients' actions and the operator's `stop()` **start**. Each Client is one `scheduleSequence`; an item starts only after the item before it in the same Client has finished.
- **when each Harness message is delivered** to the Host. Each step of the iterator is awaited first; then only its delivery goes through `scheduler.schedule`.

**What it did not order:** TCP connect, the HTTP upgrade, close handshakes, the Host's own awaits, the `ws` events, and the fake Harness's real 50 ms timer for `long`.

**Was A reached without an internal hook? Yes (Observed).** The search only had to generate the right *order*: one Client stays connected, another disconnects, the operator calls `stop()`, and that Client connects again. The rest was real-socket timing.
- I replayed the shrunk counterexample with a fixed task order, `fc.schedulerFor([2,1,3])` (`tests/replay/replay.test.ts`, a measuring tool and not part of the suite). On `plain-a-only`, `stop()` timed out in 50 of 50 replays, with 1 socket left open. On `plain-fixed`, it resolved in 50 of 50 replays, each within 5 ms (`logs/final/replay-*.log`, `replay-tally.json`).
- Read in `plain/src/server.ts:81-90`: A's window lies between the snapshot `[...connections]` and `server.close()`. While the close handshake of the still-connected Client runs, the `upgrade` handler keeps accepting. That close handshake happens entirely outside the scheduler. A is therefore reachable through real sockets, but it is not *controlled*. Observed:
  - The one-Client shapes that 3 of the 10 searches shrank to did not reproduce on replay. Both variants, disconnect by TCP reset or by close and then connect, resolved in 30 of 30 replays (`logs/final/replay-*-one-client-*.log`).
  - Shrinking ended at the minimal two-Client shape in only some seeds. Other shrunk counterexamples still carry irrelevant actions, because a candidate that passes by chance is thrown away.
- **Inferred: the seam that would make A deterministic.** The Host would need an injectable step around accepting an upgrade and around "connection closed" (or around the whole server close), so that a test could run them through `scheduler.scheduleFunction`. The Client-side stall (a Client that answers the close frame late) widens the window without touching the Host. It did not raise the find rate measurably in this run.

### 4. The shrunk counterexamples, in plain words (Observed)

- **A** (`logs/matrix-counterexamples.txt`, `plain-a-only` seeds 106 and 107, and `plain` seed 107). There is one Session and two Clients. Client 0 does nothing and stays connected. Client 1 closes its connection. The operator calls `stop()`. Client 1 connects again. Result: `stop()` has not resolved after 3 s, and 1 socket (the reconnected Client) is still open. When the test then cuts every socket, `stop()` finishes.
- **B** (`plain` seed 104, and `plain-b-only` seed 101). There is one Session and one Client, and the factory plan is `[true, false]`: the first factory call throws. The Client sends `sendPrompt "say:hello"`, and later `stop()` is called. Results:
  - The rejection "Injected: the Harness factory failed." goes unhandled.
  - `stop()` *rejects* with that error.
  - Every Client socket stays open.
  - In `usable`, the fresh Client's `stopSession` gets `internal_error`.
  - A standalone script outside vitest (`scratch/factory-throws-survive.ts`) showed the Session stuck in `running` after the failure. In plain Node without a listener, the spike's own `factory-throws.ts` ends the process with the unhandled rejection.

### 5. A plain example test for B

**Not done.** I wrote no example-based vitest test for B. The nearest is a one-off script (`scratch/factory-throws-survive.ts`), which showed B once on plain and was clean once on plain-fixed. It is not a test that was repeated.
- Inferred from the code path: B is deterministic. A factory that throws on the first prompt always leaves `#runTurns()` rejected. An example test would therefore find it every time.
- What I did observe is close to that: the properties found B in every one of 40 seed runs (`plain` and `plain-b-only`, both properties), at the latest by run 18.

### 6. New findings in plain-fixed

None. There were 0 property failures (section 2) and 0 hangs on replay.

### 7. Cost

- **Size (Observed,** `wc -l` on `tests/pbt/*.ts` and `tests/vitest.pbt.config.ts`): 13 files, 983 lines, of which 817 are code lines.
  - The biggest files are `probe-client.ts` (204), `scenario.ts` (118), `lifecycle.test.ts` (114), `server-messages.ts` (91), `scheduled-harness.ts` (88) and `actions.ts` (79).
  - For comparison, the spike's hand-written probes `late-connect.ts` and `factory-throws.ts` are 52 and 49 lines.
  - The measuring tool `tests/replay/` (about 50 lines) is not counted. It is not lint-clean.
- **Time (Observed, timestamps):** I started at 11:04. The first property ran at 11:10. The suite was lint-clean at 11:50. Replays and the stall variant followed until 12:33, and the report after that. Inferred: a person new to the fast-check scheduler would need a day or more, mostly for the pitfalls below.
- **What was hard (Observed):**
  1. **The scheduler blocks on a pending task.** `waitOne` awaits the task it released (Read, `fast-check.js`, `SchedulerImplem`). My first wrapper scheduled the Harness's `next()` promise itself. A turn that waits for a permission answer then blocked the scheduler, so the operator's `stop()` was never released and the run hung.
     - With `interruptAfterTimeLimit` and `markInterruptAsFailure: false`, fast-check reported such a hung property as **passed** after 600 s (seed 2, `logs/a-only-v1-seed2.log`).
     - Fix: schedule only the delivery of a step that has already settled, and set `fc.timeout(30 s)` and `failOnInterrupt: true`. For the same reason, Client actions never await a response.
  2. **A test bug hid B's symptom.** I wrapped `stop()` in `settle()` twice. The rejected `stop()` then looked "resolved". I found it only by comparing with a standalone script.
  3. **vitest hides unhandled rejections once a test adds its own listener.** Observed: in a minimal vitest 5.1.2 test, an unhandled rejection was reported as "Unhandled Rejection". After the test added `process.on("unhandledRejection")`, vitest reported nothing. Property (c) therefore needs its own recorder, and that recorder hides the rejection from vitest's own report.
  4. **Timing-dependent failures shrink badly** (section 3).
  5. **Lint conformance** (section 8).

### 8. Types and lint

- **Final state (Observed):** `pnpm exec tsc --noEmit -p tsconfig.json` (with `pbt` added to `include`) exits 0 with 0 errors. `lint-count.sh` (Oxlint with the spike's shared `.oxlintrc.json`, unchanged) reports **0 problems in `pbt/`**. There is no `any`, no disable comment, and no rule switched off.
- **`vitest.pbt.config.ts`: 3 problems that cannot be fixed.** `node/no-process-env` ×2 (it reads `PBT_SEED`/`PBT_RUNS`; vitest's CLI has no `--provide`), and `import/no-default-export` ×1 (vitest needs a default export).
- **Pitfall:** with `pbt/` outside the tsconfig `include`, Oxlint's type-aware pass invented errors: TS2550 on `Promise.withResolvers`, and `no-unsafe-*` from types it could not resolve.
- **First draft** (`logs/oxlint-pbt-1.json`, before the tsconfig fix): 76 problems. By rule:
  - `prefer-readonly-parameter-types` 22, `one-var` 7, `max-nested-calls` 5
  - `no-magic-numbers` 3, `sort-imports` 3, `max-statements` 3, `no-deprecated` 3
  - `no-standalone-expect` 2 + 2 (jest + vitest), `padding-around-all` 2 + 2, `padding-around-expect-groups` 2 + 2
  - `no-await-in-loop` 2, `no-optional-chaining` 2, `no-unsafe-assignment` 2, `no-unsafe-call` 2
  - 1 each: `no-undefined`, `require-await`, `sort-keys`, `no-rest-spread-properties`, `max-params`, `class-methods-use-this`, TS2550, `no-unsafe-enum-assignment`, `no-unnecessary-condition`, `switch-exhaustiveness-check`

  Four rounds of fixes brought it to 0.
- **What the fast-check API forced (Observed):**
  - `no-deprecated` ×3: the parameters `interruptAfterTimeLimit`, `markInterruptAsFailure` and `timeout` are deprecated in 4.11. The plugins `fc.timeout()` and `fc.interruptAfterTimeLimit(..., { failOnInterrupt })` replace them.
  - `no-unsafe-enum-assignment`: `verbose: 1` must be written as `fc.VerbosityLevel.Verbose`.
  - `no-standalone-expect` and the `padding-*` rules: the linter does not see a `test.prop(...)(...)` callback as a test block. I replaced `expect` with my own check (`util.isDeepStrictEqual`, which throws with both values). `node:assert` failed TS2775, because assertion functions need an explicitly annotated name.
  - `prefer-readonly-parameter-types` on the property callback: I had to annotate it as `(scheduler: Readonly<fc.Scheduler>, plan: Readonly<Scenario>)`.
  - `fc.SchedulerSequenceItem` is typed with `Promise<any>`. That was harmless here, because I only build items.

  The remaining fixes came from the general rules: `one-var`, `require-await`, `max-statements`, `switch-exhaustiveness-check` + `default-case`, `no-ternary`, `no-optional-chaining`, and `no-await-in-loop` (polling written as recursion).

### 9. Versions

Observed: `npm view fast-check time` and `npm view @fast-check/vitest time`, run on 12 December 2026:
- **fast-check 4.11.0** was published **2026-11-21T22:44Z**, 21 days before this run. It is the `latest` tag. I skipped 5.0.0-beta.2 (published 2026-12-11), because it is a prerelease.
- **@fast-check/vitest 0.6.1** was published 2026-12-01, 11 days before this run. I skipped 0.6.2 (2026-12-08, 4 days) as too new.

Your note says 4.11.0 came out on 11 December. The registry gives 21 November. The package from 11 December is `5.0.0-beta.2`, which I did not use. By the registry date, both versions I used are older than the 7-day minimum. Please check this if your rule uses a different source.

### 10. Outside the scratch folder, and what is left on the machine

- **Outside the scratch folder:**
  - I read the spike's files, `~/Projekte/dm_bench/docs/research/effect-spike.md`, and the T3 Code and Orca clones. Read: T3 Code's own code has no fast-check. Its vendored `.repos/effect` uses fast-check in Effect's own tests. Orca has none.
  - I ran `npm view` in `/tmp`.
  - Each test run wrote `/tmp/oxlint-pbt.json` and `/tmp/oxlint-pbt.err` (they are still there).
  - pnpm used its global store for the installs.
  - I wrote nothing into `~/Projekte/dm_bench` or into `effect-spike/`.
  - I ran the spike's `eval/stress/factory-throws.ts` in place; it wrote only to my `scratch/`.
- **Processes:** I stopped my last matrix run (`run-matrix.sh`, pnpm, vitest, worker). `ps aux | grep -E "vitest|run-matrix|fast-check"` now shows nothing.
- **Left in the scratch folder:**
  - The four Host copies, each with `node_modules`.
  - `tests/`, `logs/`, `scratch/`, the scripts `sync.sh`, `run-matrix.sh`, `lint-count.sh` and `extract.mjs`.
  - In each copy: `replay-tally*.json` and `pbt-replay/`.
  - Leftover temporary databases from runs I killed: 16 in `plain-a-only/.pbt-tmp/` and 1 in `plain-fixed/.pbt-tmp/`.
- **Nothing else:** no keychain items, no dialogs, no app records. I did not start T3 Code or Orca.

## Can Claude Code ask for a permission after the Host stopped the turn?

### Verdict

1. **Late ask: yes, with `interrupt()` and with the `abortController`. No, with `close()` or `return()`.** In the race window it happened every time: 22 of 22 runs with `interrupt()`, 21 of 21 runs with abort. With `close()` or `return()`, 0 of 86 runs: the SDK drops the request itself. (Observed)
2. **A pending ask on interrupt, close or return: its `signal` aborts within 0 to 7 ms, Claude Code stops waiting, and a later answer does nothing.** On abort, Claude Code gives up at once, but the SDK aborts the `signal` only about 2 s later, when the process has gone. (Observed)
3. **T3 Code cancels a request when its `signal` aborts, refuses an ask when no turn is active, and always calls `close()` after `interrupt()`. Orca cancels on the `signal`, clears its requests and then ends the process. In the code I read, it does not call `close()` on the query.** (Read)
4. **A DM Bench Host needs three things: stop with `close()`; listen to `options.signal` in `canUseTool`; and refuse any ask that arrives when no turn is running.** (Inferred)

### Setup

- **Versions (Observed).** `@anthropic-ai/claude-agent-sdk` 0.3.346, the current one on npm (`npm view @anthropic-ai/claude-agent-sdk version` → `0.3.346`). It bundles Claude Code 2.1.346. `pathToClaudeCodeExecutable` pointed at the installed `~/.local/bin/claude` → `versions/2.1.346` (`claude --version` → `2.1.346 (Claude Code)`). Node v26.11.1. The transcripts show `claude-haiku-5-5` and `"entrypoint":"sdk-ts"`.
- **Probe:** `probe.mjs`. It runs one `query()` in streaming input mode with these options: `settingSources: []` (Daniel's settings and hooks are not loaded), `permissionMode: "default"`, `tools: ["Write"]`, `model: "haiku"`, and `ANTHROPIC_API_KEY` removed from the child environment. Each run has its own empty Project folder under `projects/`.
- **Prompt:** "Create four files named a.txt, b.txt, c.txt and d.txt, each containing its own letter. Call the Write tool four times in one single response, all four calls in parallel."
- **Logging.** Each run writes timestamps (ms since start) to `logs/<method>-<timing>-<run>.jsonl`. It logs every message, every `canUseTool` call, every abort of its `signal`, the stop call, and our answer.
- **Wire tap:** `probe-wire.mjs` (12 runs, logs in `logs-wire/`). It also starts the CLI itself through `spawnClaudeCodeProcess` and logs every control frame in both directions.
- **The four ways to stop:**
  - `interrupt`: `q.interrupt()`.
  - `abort`: `abortController.abort()`.
  - `close`: `q.close()`.
  - `return`: `q.return()`, which is what `break` in a `for await` loop does.
- **When the stop comes (the "timings"):**
  - `pending`: 300 ms after the first ask. The ask is left unanswered, then answered "allow" 1.5 s after the stop.
  - `pendingNoAnswer`: the same, but answered 5 s after the stop.
  - `denyThenStop`: the spike Host's order. The first ask is answered "deny", and the stop follows in the same tick.
  - `denyThenJitter`: the same, but the stop comes 0 to 15 ms (random) after the deny.
  - `onToolUse`: the stop comes the moment the assistant message carrying the first `tool_use` arrives, before Claude Code asks.
  - `onToolUseNoAnswer`: the same, but late asks are answered only 5 s after the stop.
- **Commands:** `./runall.sh` (4 methods × 4 timings × 10 runs, 4 in parallel), `./runbatch2.sh` (40 runs), `xargs … node probe-wire.mjs` (12 runs, `jobs3.txt`). Analysis: `python3 analyze.py`, output in `analysis-batch1.txt`, `analysis-batch2-noanswer.txt` and `analysis-batch2-fastturn2.txt`. Batch 1 ran with `probe-batch1.mjs`, which is `probe.mjs` before batch 2's additions.
- **Total:** 214 runs, counting two trial runs.

### Baseline: Claude Code asks one at a time

**Observed** (`node probe.mjs none none 0`, every ask denied after 500 ms):
- The four Writes come as four assistant messages, about 300 ms apart.
- Claude Code asks for them one after another, never two at once.
- The next ask arrives 3 to 6 ms after the previous answer: `answer n=1 t=3957` → `ask n=2 t=3968`, `answer n=2 t=4469` → `ask n=3 t=4473`.

So the dangerous moment is right after the Host answers or cancels one ask: the next one follows within a few ms.

### Q1: can `canUseTool` be called after the stop?

Runs with a call to `canUseTool` after the stop call (Observed; `analysis-batch1.txt`, `analysis-batch2-*.txt`, `logs-wire/`):

| Stop | `onToolUse` | `denyThenStop` | `denyThenJitter` | `pending` |
|---|---|---|---|---|
| `interrupt` | **10/10**, +10/10 (turn-2 test), +2/2 wire | 0/10, 0/1 wire | 0/10 | 0/10, 0/10 (turn-2 test), 0/1 wire |
| `abort` | **10/10**, +10/10 (`NoAnswer`), +1/1 wire | 0/10 | **2/10** | 0/10, 0/10 (`NoAnswer`), 0/1 wire |
| `close` | 0/10 (0 asks at all), 0/3 wire | 0/10, 0/2 wire | 0/10 | 0/10 |
| `return` | 0/10 (0 asks at all), 0/1 wire | 0/10 | 0/10 | 0/10 |

- **`interrupt` (Observed).** The late ask came 3 to 18 ms after the `interrupt()` call. Its `signal` aborted 0 to 2 ms after it arrived. Each time, the ask arrived before `interrupt()` resolved, which happened 1 to 2 ms after the ask. The wire shows why (`logs-wire/interrupt-onToolUse-w1.jsonl`):
  ```
  1708 wire_out control_request interrupt
  1721 wire_in  control_request can_use_tool Write
  1722 ask n=1 late=true signalAbortedAtCall=false
  1723 wire_in  control_cancel_request (same id)
  1723 wire_in  control_response (the interrupt)
  1723 ask_signal_aborted n=1
  1724 interrupt_resolved
  ```
  Claude Code had already decided to ask when the interrupt reached it. It then withdraws the ask with `control_cancel_request` before it acknowledges the interrupt.
- **`abort` (Observed).** The late ask came 2 to 17 ms after `abort()`, and its `signal` was not aborted. The SDK kept delivering messages for about 2 s more: the assistant messages for b.txt, c.txt and d.txt, and their failed tool results. It aborted the late ask's `signal` only 1,988 to 2,000 ms after the ask, together with the iterator error `Claude Code process aborted by user`. The process exited with code 143, about 2.5 s after the abort. Wire (`logs-wire/abort-onToolUseNoAnswer-w1.jsonl`): `4510 stop` → `4511 wire_stdin_end` → `4516 wire_in can_use_tool` → `4517 ask late=true` → `6513 ask_signal_aborted` → `7043 wire_exit 143`. Claude Code sent no `control_cancel_request`.
- **`close` and `return` (Observed).** Claude Code still sent the request: `logs-wire/close-onToolUse-w1.jsonl` shows `1546 stop` → `1548 wire_stdin_end` → `1561 wire_in control_request can_use_tool Write`. `canUseTool` was never called: 0 asks in all 20 `onToolUse` runs.
- **Read: why `close` and `return` are safe.** In `node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs`:
  - `close()` calls `cleanup()`, which sets `cleanupPerformed=!0` synchronously.
  - `handleControlRequest` begins with `if(this.cleanupPerformed){W(\`…arrived after close — skipping\`);return}`, and it calls `canUseTool` with no `await` before it.
  - `return()` is `async return(e){return await this.cleanup(),…}`.
  - On abort, only the transport closes (`this.abortHandler=()=>this.close()` in `ProcessTransport`). That ends stdin and sends SIGTERM after `qst=2000` ms. The query's `cleanupPerformed` stays false until the process's output has ended.

### Q2: what happens to a pending ask?

Observed, from the `pending` and `pendingNoAnswer` runs, 10 each:

| Stop | `signal` aborted | Claude Code's tool result | Later answer |
|---|---|---|---|
| `interrupt` | 1 to 7 ms after the stop, 10/10 (+10/10 turn-2 test) | "The user doesn't want to proceed with this tool use. The tool use was rejected …"; the turn ends with `result` `error_during_execution` | written to the wire as a `control_response` for the withdrawn id and ignored. No file written, 10/10 |
| `close` | 0 to 2 ms after the stop, 10/10 | none (the process is killed, exit 143) | not written; no file |
| `return` | 0 to 1 ms after the stop, 10/10 | none | not written; no file |
| `abort` | **never within 1.5 s** (10/10). In the `NoAnswer` runs, **2,004 to 2,007 ms** after the stop (10/10) | at once: "Tool permission request failed: AbortError: Tool permission stream closed before response received". The other Writes fail with "AbortError: Stream closed" | not written (stdin already ended); no file |

- **Does the SDK still wait for the answer?** With `interrupt`, yes. The callback's promise stays open, and when it resolves, the SDK writes the answer to Claude Code. Claude Code ignores it: in `logs-wire/interrupt-pending-w1.jsonl` an "allow" for a.txt was written at 5781, during turn 2, and no a.txt appeared. With `close` and `return`, the SDK drops the answer (`if(this.cleanupPerformed)return;` after the `await`). With `abort`, Claude Code gave up at once, but the callback still looks live for about 2 s.
- **The spike's order, `close` with a deny first (Observed).** The deny is never written. `logs-wire/close-denyThenStop-w1.jsonl` has no `wire_out control_response`: close() runs before the deny's write, which waits a few microtasks. Claude Code is killed either way.
- **The spike's order, `interrupt` with a deny first (Observed).** The interrupt goes out before the deny: `1723 wire_out interrupt`, `1724 wire_out control_response deny`. Claude Code then cancels the request.

### Q3: can an ask from the old turn arrive in a new turn?

**Observed: no, in 64 runs.**
- 40 runs (`interrupt`, batch 1, all four timings): the second prompt, "Reply with the single word OK", was sent 2 s after the first turn's `result`.
- 20 runs (`TURN2=fastwrite`): a Write prompt for e.txt was sent the moment `interrupt()` resolved, 1 to 18 ms after the stop.
- 4 wire runs.

In every run the only ask in turn 2 was for turn 2's own `tool_use` id. A stale ask of turn 1 never appeared. In 11 runs a stale "allow" for turn 1's a.txt was answered while turn 2 was running. It did nothing: no a.txt, and turn 2's own ask was handled normally.

### Q4: how often

These are counts, not rates.
- The late ask under `interrupt` and `abort` happened every time we stopped between the `tool_use` message and Claude Code's ask. That window is about 5 to 18 ms after the `tool_use` arrives.
- With a stop 0 to 15 ms after a deny, the next ask came after the abort in 2 of 10 runs.
- A stop that is not timed to that window will hit it less often. How often depends on when a user presses Stop.

### How T3 Code and Orca handle it (Read)

**T3 Code**, `pingdotgg/t3code` main at `909192d8`, file `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`. The installed app is 0.1.15, which matches `apps/server/package.json`. The deny string below is also in the installed `app.asar`; `grep -c` returned 1.
- **No active turn:** lines 14415-14421. `canUseTool` denies at once with "Claude V2 adapter has no active turn for this tool request." when `activeTurn` is null. The turn's end clears `activeTurn` (11556-11558).
- **Cancel on the signal:** lines 5455-5468, `awaitClaudeApprovalDecision`. The user's decision races `callbackOptions.signal`, and an abort counts as "cancel". Line 14661 then calls `cancelWithdrawnRequest` (10840-10843: "Claude withdraws a permission request it no longer needs …"). That marks the request card "cancelled".
- **Interrupt, then close:** lines 16273-16345, `interruptTurn`. It calls `query.interrupt()` with a 10 s timeout (16320), then always `query.close()` (16329). It then waits up to `CLAUDE_STOP_CONFIRM_TIMEOUT_MS = 10_000` (433) for the query to end.
- **Stale answers refused:** lines 17608-17620. An answer to an unknown request fails with "No pending Claude runtime request …".
- **`return()`:** line 1380 says the raw generator's `return()` "queues behind a pending CLI read and deadlocks interruption". We saw `return()` resolve only when the iterator ended, about 2 s after the call.

**Orca**, `stablyai/orca` main at `cf150aa24`; the installed app is 1.4.299.
- **Cancel on the signal:** `src/main/claude/structured/permissions/claude-structured-inbound-control.ts` lines 94-111. On abort it forgets the request, emits `prompt-cancelled`, and settles with `null`, so the SDK writes no response. An already-aborted signal is handled at once (106-109).
- **Clear, then close:** `src/main/claude/structured/lifecycle/claude-structured-session-close.ts` lines 119-130. Closing a Session clears every request with `settle(null)`, then awaits `connection.close()`. That is the spike Host's order.
- **Orca's close does not call `query.close()`:** `src/main/claude/claude-stream-json-connection.ts` lines 269-300. `close` ends the prompt input (`inbox.end()`) and has its own process manager end the child. A grep of `src/main/claude` found no `query.close()`. The reader (205-228) calls `return()` only on the inner message iterator, and only when it stops early.
- **An abort reason for "the agent ended":** `src/main/claude/claude-agent-ended-abort.ts` lines 4-6 say "The SDK aborts every open request alike on end of output". Lines 20-38 mark such aborts.
- **Inferred, not run in Orca.** Orca's close works like our `abort` case. A late ask can therefore reach its `canUseTool` after the requests were cleared, and it is shown until the process's output ends and the SDK aborts its signal, about 2 s later.
- Orca has no "no active turn" refusal in `canUseTool`. A read-only Session is refused (61-66).

### What a DM Bench Host needs (Inferred)

1. **Stop and close with `query.close()`, never with the `abortController`.** After `close()`, the SDK never calls `canUseTool` again (0/86), and a pending ask's signal aborts within 2 ms. With abort, asks keep arriving for about 2 s with live-looking signals.
2. **`canUseTool` must take `options.signal`.** When the signal aborts, the request leaves the pending list, and Clients are told it was cancelled. The spike's callback ignores the signal (`plain/src/session.ts:136`, `canUseTool: async (toolName, input) =>`). With `interrupt()`, that alone produces defect C's symptom: a request that arrived after the stop stays listed, although Claude Code withdrew it 1 ms later.
3. **Refuse an ask when no turn is running or the Session is stopping.** Answer "deny" at once and do not list it, as T3 Code does. Also, `answerPermission` must not move a Session to "running" unless a turn is live (`session.ts:83-85`). This closes C for any Harness, also for the fake one and for a future one that does not have the SDK's guard.
4. **If DM Bench uses `interrupt()` to stop a turn but keep the process:** treat every ask that arrives before `interrupt()` resolves as possibly withdrawn, and rely on the signal. No ask of the old turn arrived after `interrupt()` resolved (0/64).

### Residual risks

- Only the Write tool and only Haiku 5.5 were tried. Bash, AskUserQuestion, MCP tools, subagent asks (`agentID`) and hooks may take other paths in Claude Code.
- Claude Code asked serially for four Writes. Concurrency-safe tools might ask in parallel, and that was not tested.
- 10 runs per cell show that the race exists, not how often it happens in real use.
- The SDK guard after `close()` is observed for SDK 0.3.346 and Claude Code 2.1.346 only. These change almost daily, so a Milestone 1 ticket must re-check them.
- T3 Code and Orca were read on `main`, not run. Orca's late-ask behaviour is inferred.

### What I did outside the scratch folder, and what is left

- **`~/Projekte/dm_bench-reference/t3code` and `orca`:** ran `git pull` (t3code `098e018d` → `909192d8`, orca `6d91bf33` → `cf150aa24`).
- **Read only:** grepped `/Applications/T3 Code (Beta).app` and `/Applications/Orca.app` `app.asar` for strings. Read `~/.claude/settings.json`, `~/.claude.json` and `~/.claude/history.jsonl` (grep only).
- **Claude Code session records:** Claude Code wrote 214 transcripts, one per run, entrypoint `sdk-ts`, about 29 MB in total. They are in 214 folders `~/.claude/projects/-Users-danielmulec-Projekte-dm-bench-check-stack-verification-probe-sdk-late-ask-projects-*`. They are left in place. To remove them: `rm -rf ~/.claude/projects/-Users-danielmulec-Projekte-dm-bench-check-stack-verification-probe-sdk-late-ask-projects-*`. No entries in `~/.claude.json`, `history.jsonl`, `session-env` or `file-history` match these Sessions.
- **Subscription use:** 214 short Haiku turns on Daniel's Claude subscription.
- **Nothing else:** no processes left running (checked with `ps`), no keychain items, no dialogs answered, nothing written to `~/Projekte/dm_bench`. The `/tmp/mysids.txt` helper file was deleted.
- **In the scratch folder:** the scripts, the logs, `node_modules` (388 MB) and empty `projects/` folders.
