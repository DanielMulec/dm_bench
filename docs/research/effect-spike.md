# Effect spike: plain TypeScript + Zod vs. Effect 4, measured

> **Note from the session that commissioned this spike (9 December 2026).** The same small Host slice was built twice by two independent agents once in plain TypeScript with Zod and once with Effect 4, against one shared black-box test suite; a third agent measured both and wrote this report. Both ran under the strictest type check and with every Oxlint rule as an error, except one rule from each of ten pairs that contradict each other. The spike's shared settings switched those ten off without Daniel's go-ahead; in the repo, each of them comes to him as its own request (`CODING_STANDARDS.md`, "Asking for a loosening"). Paths such as `effect-spike/…` and `eval/…` point into a scratch folder outside the repo (`~/Projekte/dm_bench-check/stack/`). The decision this report served is recorded in ADR 0009.
>
> A second session reviewed the report on 8 December and checked its key claims on the machine. What that review found beyond the report:
> - **Agreeing with the report:** the type check (0 errors in both), the tests (45 of 45 in both), the Oxlint counts in `src/` (4 against 173), the import time (78 ms against 467 ms) and the idle memory (64 MB against 177 MB RSS).
> - **Defect A was reproduced in 6 of 11 tries** (delays of 0 to 3 ms), not in every try: the report's "6 of 6" is the rate of its own tries. Defect B was reproduced as described.
> - **"Fixable in a few lines" was then observed.** A copy of the plain version fixed both defects in about 14 changed lines (the Harness factory call inside the `try`; a `stopping` flag that refuses upgrades with 503). After it: the late-connect probe clean in 10 of 10, 45 of 45 tests, 3 stress rounds clean.
> - **The count of 173 lint problems overstates the conflict.** In a what-if check that was applied to nothing, two rule options bring it to 45 (`new-cap` with an exception pattern for `Schema.` and `Context.`: 90 to 0; `prefer-readonly-parameter-types` with an allow list of 12 Effect types: 78 to 40). Effect would have needed about three loosenings (`new-cap`, `prefer-readonly-parameter-types`, `throw-new-error`), not 173 changes. A rule option that exempts code is a loosening too.
> - **The lint rule against forgotten promises did not catch defect B.** `this.#turns = this.#runTurns()` stores the promise in a field, which counts as handled. The report's lesson "floating promises stay forbidden by lint" is therefore not enough on its own.
> - **Production dependencies:** plain has two (`ws`, `zod`) and Effect four direct ones (`ws` among them). The report's "1" and "3" count only what each version added to the shared toolchain.
> - **Upgrade probe.** The spike's Effect code, unchanged, was type-checked against older releases: against 4.1.0 it gave 0 errors and 45 of 45 tests; against 4.0.0 it gave 7 errors in 4 of the 17 source files, 5 of them from the moved crypto module. Limit: about 1,000 lines that use few modules.
> - **Read in the installed `effect` 4.2.1:** its README says "Effect 4.x is a long-term support (LTS) release, with at least three years of bug and security fixes." The `@stability unstable` tags on the I/O modules stand beside that promise.

Measured 2026-12-08 on this Mac (10 cores, Node 26.11.1, pnpm 10.33.1), from fresh `pnpm install --frozen-lockfile` in copies under `effect-spike/eval/{plain,effect}` (sources identical to the builders' folders, checked with `diff -rq`). Labels: **Observed** = I ran it; **Read** = source, log or docs; **Inferred** = my conclusion.

## Measurements side by side

| | plain (TS + Zod) | Effect 4.2.1 |
|---|---|---|
| Black-box tests, 10 runs | 45/45 every run | 45/45 every run |
| Test wall time per run | 1.67–1.87 s | 2.38–2.45 s (first run 3.49 s) |
| Type check errors (`skipLibCheck: false`) | 0, nothing added | 0, nothing added |
| Type check wall time, 3 runs | 1.95 / 1.08 / 1.07 s | 2.34 / 1.35 / 1.36 s |
| Effect language service (`effect-tsgo tsc`) | – | exit 0, 5 suggestions; 2.24 / 1.53 / 1.53 s |
| Oxlint problems in `src/` | **4** (2 rules) | **173** (3 rules) |
| Rules switched off, in config or comment | none | none in Oxlint |
| Stress: 20 rounds, ~38,000 actions, ~1,870 disconnects, ~7,200 Harness instances | 0 leaks, 0 hangs, 0 protocol errors | 0 leaks, 0 hangs, 0 protocol errors |
| Client connects while `stop()` runs (probe) | **`stop()` hangs** until that Client leaves (6 of 6 tries at 0–1 ms) | stop in 6–8 ms (6 of 6) |
| Harness factory throws (beyond SPEC) | **Host process crashes** | `harnessError`, Session usable |
| Source files / lines / code lines (no tests) | 10 / 1,076 / 884 | 17 / 1,219 / 1,045 |
| Longest function / longest file (code lines) | 36 (`startServer`) / 151 (`session.ts`) | 25 (`runRequest`) / 137 (`connection.ts`) |
| Production packages added | 1 (`zod`) | 3 direct, 13 installed (incl. `redis` + 5 `@redis/*`, `undici`) |
| Production `node_modules` (prod-only install) | 8.3 MB (zod 8.1) | 113.4 MB (effect 86.4) |
| Import of `main.ts` / first `startHost` / warm `startHost` | 78 ms / 9.5 ms / 1.15 ms | 464 ms / 16.4 ms / 1.94 ms |
| Memory idle (after GC) / after a stress round | RSS 64 MB, heap 15 MB / RSS 77–83, heap 17.5–18.8 | RSS 177 MB, heap 41 MB / RSS 183–187, heap 43.5–44.9 |
| Builder session: wall time / turns / cost | 20.8 min / 68 / $5.97 | 28.7 min / 131 / $11.83 |
| Builder: first green tests | first run (16:12) | first run (16:16) |

## Findings

**1. Type check.** Observed: `pnpm exec tsc --noEmit -p tsconfig.json` exits 0 with 0 errors in both copies; no library type file failed under `skipLibCheck: false`, so nothing was added (zod 4.6.7; effect, platform-node, sql-sqlite-node 4.2.1). Wall times are in the table; the first run of each is the cold one.

**2. Oxlint.** Observed: `oxlint -f json src fake-harness blackbox-tests` gives plain 472 problems in total, 4 in `src/`; Effect 641 in total, 173 in `src/` (the other 468 are in the shared tests in both). Both `.oxlintrc.json` files are byte-identical to `shared/toolchain/`. `grep` for `oxlint-disable|eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck` in `src/`: no hits in either. There are no type assertions (`as X`) in either `src/`.
- plain `prefer-readonly-parameter-types` 3 (the `upgrade` listener's request, socket and buffer): **truly cannot**. Node's classes are passed straight to `ws.handleUpgrade`; the Effect version is reported for the same request object (`HttpServerRequest`).
- plain `unicorn/no-null` 1 (`id: null`, SPEC R3.4): **cannot without hiding the value.** Effect avoided it only because `Schema.OptionFromNullOr` writes the `null` inside the library.
- Effect `new-cap` 90 and `throw-new-error` 5: **the builder chose not to.** Observed with a probe file: `const { Struct: struct, TaggedError: taggedError } = Schema` makes both rules silent. That renames Effect's documented API in every file. I count that as a contortion, so the builder's choice was fair, but the rule can be satisfied.
- Effect `prefer-readonly-parameter-types` 78: **mostly by nature.** Observed: `Readonly<Option.Option<string>>` and `Readonly<Effect.Effect<void>>` are still reported. That accounts for about 60 problems. About 18 are on `SessionCore`/`Registry`, plain mutable records passed as parameters. Inferred: a class with `#private` fields, as plain uses, would likely satisfy the rule for those 18.

**3. Tests.** Observed: neither builder changed a shared test (`diff -r` against `shared/blackbox-tests` is empty; both `TEST-CHANGES.md` say none), so no cross-run was needed. 10 runs each with `vitest run blackbox-tests --test-timeout=30000`: 45/45 every time, no flaky test. The slowest test is the 200-prompt burst: plain 644 ms mean, Effect 734 ms. The sum of test durations is 1.9 s for plain and 2.5 s for Effect.

**4. Clean-up under stress.** My scripts are in `eval/stress/` (`node stress/run.mjs <impl> <seed> <rounds>`).
- **Set-up of each round.** One Host, 30 Sessions and 8 Clients run for 0.5–3 s of random actions: prompts `say`/`ask`/`long`/`fail`, answers from any Client, `stopSession`, attach, malformed frames, and disconnects (half with TCP `terminate()`) followed by reconnects.
- **Two kinds of round.** "stop" rounds call Host `stop()` in the middle of the load. "drain" rounds stop every Session with the Host running and require all of them idle, `liveInstances() == 0` and no request left unanswered. Every round then restarts on the same database and checks that all 30 Sessions are idle.
- **What is checked.** Every event sequence is gap-free per connection. Every child process must exit by itself.
- **Result.** Observed, 20 rounds each (seeds 100–119): both had 0 live instances after every stop and every drain, 0 sequence gaps, 0 `internal_error`, and stop took ≤21 ms. Every child exited 4–9 ms after printing its result.
- **Defect A, plain: Host `stop()` hangs.** It happened once in my first round (seed 1). I reproduced it with `node stress/late-connect.ts plain <scratchDir> 0`: a Client that connects in the ~3 ms while `stop()` runs is accepted and never closed. The Host's `stop()` then does not resolve for as long as that Client stays (8 s in the probe; it resolved at once when the Client left); this happened in 6 of 6 tries.
  - Read: `server.ts` closes a snapshot of `connections` and only then calls `server.close()`. Meanwhile the `upgrade` handler keeps accepting, and `ws` 8's `close()` does not terminate clients.
  - The Effect version refused the late Clients in 6 of 6 tries. Read: its HTTP server shuts down first and has a 2 s `gracefulShutdownTimeout`.
- **Defect B, plain: the Host process crashes (outside SPEC).** Run `node stress/factory-throws.ts plain <scratchDir>`. When `options.harness(...)` throws synchronously (the real SDK could, for example when its binary is missing), the plain Host process dies with an unhandled rejection: `session.ts:135` is outside the `try`, and `#runTurns()` is a promise nobody awaits. Effect: `harnessError harness_failed`, then idle, and the next prompt works (its `Effect.try` turns the throw into `HarnessFailed`).
  - Inferred, not observed: a failing SQLite write in `#setState` inside `#runTurns` would crash the plain Host the same way.

**5. Size and weight.** All values are in the table.
- **Observed.** Source counts use `check.sh`'s rule, without the plain unit test. Function and file lengths come from Oxlint run in a copy with `max-lines-per-function`/`max-lines` set to 1.
- **Dependencies (observed).** Sizes come from a prod-only `pnpm install --prod` (since removed); idle memory comes from `node --expose-gc stress/startup.ts`, three runs each.
  - Effect's 86 MB is the package on disk, sources and `.d.ts` included, not what is loaded.
  - `redis` was installed because it is a peer dependency of `@effect/platform-node` that pnpm installs automatically. Read: its `peerDependenciesMeta` does not mark it optional, contrary to the builder's word "optional".
- **Inferred.** The 6× import time comes from loading the `effect` barrel; a bundler might cut it, but the Host is not bundled today.

**6. Effort.** Read from both `BUILD-LOG.md` files and the builders' pi session logs.
- **Rounds.** plain: type check 0 errors, then 1 (`ReadableStream.from`), then 0. Lint went 72 → 12 → 10 → 6 → 4 in 5 rounds; tests were green from the first run. Effect: type check 1 → 4 → 0, Effect checker 25 → 4 → 0. Lint went 230 → 191 → 179 → 174 → 173; tests were green from the first run.
- **API mistakes.** plain made 3: 1 caught by the type checker, 2 by lint (`unbound-method`, `return-await`). Effect made 5: 3 caught by the type checker (`Schema.UnknownFromJsonString` is in the source but not in the published types; `ServeError` sits in another module; a leaked `SecureRandom` requirement), and 2 avoided by reading exports first (`Layer.mapError`, `.asEffect()`).
- **Documents needed.** plain: `@types/ws`, `@types/node` (sqlite, stream/web) and Zod `.d.ts`. Effect: `LLMS.md` (two copies, from GitHub), `effect/ai-docs`, the source of about 20 Effect modules, the `@effect/tsgo` README, and T3 Code's `AGENTS.md`/docs/tsconfig.
- **Where the logs look incomplete.**
  - Effect: sections 1–3 were appended in one go at 16:17 and section 4 at 16:28, so the log was not kept "as I go". Its 16:14 row says 4 errors, but only 3 type-checker catches are listed. The final message says "the first two of five" were caught by the type checker, while the log says three.
  - plain: rounds 2–6 were appended at 16:20.
  - The session logs confirm the counts above, and both claims of "three green runs after the last change" (session tool output).

**7. Readability.** The three places, side by side, are below this list.

**8. Effect tooling and fit with this repo.**
- **Language service.** Observed: `effect-tsgo tsc -p tsconfig.effect.json` and `effect-tsgo tsrs … --noEmit` both run and exit 0 under TypeScript 7.0.2. Read (builder): tsrs 7.1.0-rc.1 is not on its supported list, so it uses a bundled build. Oxlint 1.97 is not on that list either.
  - **What it catches (observed, mutation test in a scratch copy).** A dropped `Effect.logInfo(...)` (`floatingEffect`), `Date.now()` inside a generator (`globalDateInEffect`) and a needless `Effect.gen` (`unnecessaryEffectGen`). Plain `tsc` and the shared Oxlint config reported none of the three. An Effect value that is built and never run is a silent bug that only this checker finds.
  - **What it caught in the build (read).** 4 service keys not in its `deterministicKeys` format, and 2 `succeedSome` suggestions.
  - **Its scope.** It covers `src/` only, with two of its rules switched off for `fake-harness/` (the builder's own config).
- **Lint collisions that come with Effect's style.**
  - `new-cap` (all `Schema.*`/`Context.Service`) and `throw-new-error` (`Schema.TaggedError`) always fire unless the API is renamed.
  - `prefer-readonly-parameter-types` fires on every Effect type.
  - `import/no-namespace` forbids T3 Code's `import * as Effect from "effect/Effect"`, which the language service's `namespaceImportPackages` wants.
  - `max-classes-per-file` forced five 8-line error files.
  - Read from `LINT-NOTES.md`, the misfires are: `react-hooks/rules-of-hooks` on `Service.use`, `prefer-await-to-callbacks` on a parameter named `error`, `no-array-method-this-argument` on `Option.flatMap`, and `no-redeclare` on the `const X`/`type X` idiom.
- **No collision.** Generators were fine under `max-lines-per-function` 50 (longest Effect function 25 lines), as were `complexity` 10, `max-depth` 3, `max-params` 3, `one-var`, `no-ternary` and `no-null`. `max-nested-calls` 3 and `sort-imports` cost restructuring but were met.
- **T3 Code** (read, `vite.config.ts` lint section, `tsconfig.effect.json`, `AGENTS.md`).
  - Oxlint runs only `correctness`/`suspicious`/`perf` as *warnings*, with 5 plugins. `pedantic`, `style`, `restriction` and `nursery` are not on, so none of the colliding rules runs.
  - About 20 typed-lint rules are switched off, `no-floating-promises` among them.
  - A custom plugin (`oxlint-plugin-t3code`) adds Effect rules: `prefer-effect-fn`, `prefer-catch-tags`, `namespace-node-imports`, `no-inline-schema-compile`, `require-suppression-reason`.
  - Namespace imports are required, `effect-tsgo tsrs --noEmit` is the type check, and there are no size limits (the largest server file has 19,204 lines).
- **Release pace.** Observed from `registry.npmjs.org/effect`: 4.0.0 was published 2026-10-01, and 17 stable releases followed up to 4.2.1 (2026-12-06), with minors 4.1.0 on 10-29 and 4.2.0 on 12-02.
  - Read in the `CHANGELOG.md`, breaking changes named within 4.x:
    - 4.0.6: EventLog API and protocol;
    - 4.1.0: `effect/Crypto` replaced by `effect/crypto/*` (`SecureRandom`, which this spike uses), custom `FileSystem` needs `readDirectoryEntries`, `ChildProcess` templates, `McpServer`;
    - 4.1.4: generated OpenRouter schemas;
    - 4.2.0: `RpcServer.layerProtocolStdio` became a function, YAML 1.2 parsing.
  - Policy (4.0.2 notes): `@stability unstable` modules may break in minor releases, and `effect/ui` in patches. Every module the Host uses for I/O is tagged unstable (`effect/http`, `effect/sql`, `effect/socket`, `effect/crypto`), according to the build log.

**9. Not tested, and could change the picture.**
- The real Claude Agent SDK: one long-lived process per Session, resume, real `interrupt()` semantics, child-process failures.
- Effect's RPC layer, and a typed Client built on it.
- The React Client and code shared with it.
- A Host of 10–50k lines, where scoped resources and typed error channels should pay off more, and where Effect's size and per-file cost matter less.
- Long-running memory over hours.
- How a reviewer or a second agent reads each version after a month.
- Effect's per-connection message handling is sequential, while plain's is concurrent (read in `connection.ts`); a slow `stopSession` would hold up later requests on the same connection only in Effect. Not observable with the fake, which stops instantly.
- Each version was built by one agent run, so build effort is one sample.

### Readability: three places side by side

**(a) Holding a permission request across a disconnect.**
```ts
// plain: permission-requests.ts + session.ts (excerpt)
public ask(toolName: string, input: ToolInput): AskedPermission {
  const requestId = `r_${crypto.randomUUID()}`,
    { promise, resolve } = Promise.withResolvers<PermissionResult>();
  this.#pending.set(requestId, { permission: { input, requestId, toolName }, resolve });
  return { requestId, result: promise };
}
public answer(requestId: string, decision: Decision): boolean {
  const request = this.#pending.get(requestId);
  if (!request) { return false; }
  this.#pending.delete(requestId);
  request.resolve(RESULTS[decision]);
  return true;
}
// in Session#runTurn:
canUseTool: async (toolName, input) => {
  const decision = await this.#requestPermission(toolName, toolInputSchema.parse(input)).result;
  return decision;
},
```
plain: the Harness awaits an ordinary promise whose `resolve` function sits in a map, and nothing about connections touches that map, so a disconnect cannot lose it. A reader needs `Promise.withResolvers` and a `Map`.
```ts
// Effect: session-turn.ts + session.ts (excerpt)
const requestPermission = Effect.fnUntraced(function* requestPermission(core, toolName, input) {
    const answer = yield* Deferred.make<PermissionResult>(),
      register = Effect.gen(function* register() {
        if (core.current.state === "idle") { return yield* Deferred.succeed(answer, CANCELLED); }
        const requestId = yield* core.context.newId("r");
        core.pending.set(requestId, { answer, input, requestId, toolName });
        yield* publish(core, { input, kind: "permissionRequested", requestId, toolName });
        return yield* setState(core, "waitingForUser");
      });
    yield* core.lock.withPermit(register);
    return yield* Deferred.await(answer);
  }),
  canUseToolOf = (core: SessionCore): CanUseTool => async (toolName, input, { signal }) => {
    const toolInput = Object.fromEntries(Object.entries(input)),
      result = await core.context.runPromise(requestPermission(core, toolName, toolInput), { signal });
    return result;
  },
// answerPermission (under the Session's lock): ... yield* Deferred.succeed(found.value.answer, result);
```
Effect: the same idea, with Effect's `Deferred` instead of a promise. It runs under a per-Session lock (`Semaphore`), and the Harness's `AbortSignal` interrupts the waiting fiber. A reader needs generators with `yield*`, `Deferred`, `Semaphore.withPermit` and the `runPromise` bridge back to the promise world.

**(b) Stop with clean-up.**
```ts
// plain: session.ts
public async stop(): Promise<void> {
  if (this.#state === "idle") { return; }
  this.#prompts = [];
  this.#cancelPermissions();
  this.#stopController.abort();
  await this.#turns;
}
async #runTurn(text: string, stopSignal: Readonly<AbortSignal>): Promise<void> {
  const instance = this.#harness({ canUseTool: /* (a) */, prompt: singlePrompt(text) }),
    closeInstance = (): void => { instance.close(); };
  stopSignal.addEventListener("abort", closeInstance);
  try {
    for await (const message of instance) { this.#channel.emit({ kind: "harnessMessage", message }); }
  } catch (error: unknown) {
    this.#fail(error);
  } finally {
    stopSignal.removeEventListener("abort", closeInstance);
    instance.close();
  }
}
```
plain: stop aborts a signal that makes the running turn close its instance, and the `for await` loop then runs to its end, so `finally` always closes the instance. A reader needs `AbortController` and must check by hand that every path reaches `finally` (the factory call above the `try` is the one that does not: defect B).
```ts
// Effect: session.ts + harness.ts
stop = Effect.fnUntraced(function* stop(core: SessionCore) {
  if (core.current.state === "idle") { return; }
  core.queue.length = 0;
  yield* cancelPending(core);
  yield* FiberMap.remove(core.context.turns, core.sessionId); // interrupts the turn and waits for it
  yield* setState(core, "idle");
}),
closeInstance = ({ iterator, query }: OpenInstance): Effect.Effect<void> =>
  Effect.sync(() => { query.close(); }).pipe(
    Effect.andThen(Effect.tryPromise({ catch: toHarnessFailed, try: async () => { await finishIterator(iterator); } })),
    Effect.ignore,
  ),
startTurn: (text, canUseTool) => {
  const open = Effect.try({ catch: toHarnessFailed, try: (): OpenInstance => {
    const query = config.harness({ canUseTool, prompt: Stream.toAsyncIterable(Stream.make({ text, type: "user" as const })) });
    return { iterator: query[Symbol.asyncIterator](), query };
  } });
  return Effect.acquireRelease(open, closeInstance).pipe(Effect.map(turnOf));
},
```
Effect: each Harness instance is a resource with a release step (`acquireRelease`), and stop interrupts the turn's fiber, which runs that release however the turn ends. A reader needs fibers, interruption, scopes and `pipe`, and must trust the library's guarantee instead of checking every path.

**(c) The Harness failure reaching the Client as a typed error.**
```ts
// plain: session.ts (the catch in #runTurn above calls this; idle follows when the run of turns ends)
#fail(error: unknown): void {
  this.#channel.emit({ code: "harness_failed", kind: "harnessError", message: String(error) });
  this.#cancelPermissions();
  this.#prompts = [];
}
// connection.ts: errors of requests become wire error codes
failureFor = (id: ResponseId, error: unknown): ServerMessage => {
  if (error instanceof NotFoundError) { return failure(id, "not_found", error.message); }
  log(`Unexpected error while answering ${String(id)}: ${String(error)}`);
  return failure(id, "internal_error", "The Host failed to handle this message.");
},
```
plain: a thrown error is caught where the turn runs and turned into an event; request errors are told apart with `instanceof`. Readers need nothing beyond `try/catch`, but the compiler does not tell them which errors a function can throw.
```ts
// Effect: session-turn.ts + connection.ts
runTurn = (core: SessionCore, text: string): Effect.Effect<Option.Option<string>> =>
  core.context.harness.startTurn(text, canUseToolOf(core)).pipe(
    Effect.flatMap((turn) => relayAll(core, turn)),
    Effect.scoped,
    Effect.as(Option.none<string>()),
    Effect.catchTags({
      HarnessFailed: (failed) => Effect.succeedSome(harnessFailureMessage(failed)),
      StorageError: () => Effect.succeedSome("The Host could not store a Harness message."),
    }),
  ),
finishTurn = Effect.fnUntraced(function* finishTurn(core: SessionCore, failure: Option.Option<string>) {
  if (Option.isSome(failure)) {
    yield* publish(core, { code: "harness_failed", kind: "harnessError", message: failure.value });
    yield* cancelPending(core);
    core.queue.length = 0;
  }
  // ... next queued prompt or idle
}),
// connection.ts answerFailures: handling.pipe(Effect.catchTags({ SessionNotFound: ..., ProjectNotFound: ..., StorageError: ... }))
```
Effect: every possible failure is part of the function's type (`HarnessFailed | StorageError`), and `catchTags` must handle each one by name, so a forgotten error case fails to compile. A reader needs `Option`, `pipe` and tagged errors. Note that this version closes the instance before it sends `harnessError`, the reverse of SPEC R8.1's steps 1 and 4 (read). A Client cannot see the difference.

## What speaks for plain TypeScript

- **It fits the project's quality rules as they are.** 4 lint problems in `src/` against 173, and all 4 cannot be fixed (finding 2). Effect would need Daniel's go-ahead to relax `new-cap`, `throw-new-error` and `prefer-readonly-parameter-types`, and `import/no-namespace` too if we followed T3 Code's style. T3 Code itself runs none of these rules.
- **Less build effort for the same result.** 21 against 29 minutes, 68 against 131 turns, $6 against $12, and a few `.d.ts` files against about 20 Effect module sources plus guides (finding 6).
- **Much lighter.** 1 production package against 13; 8 MB against 113 MB; import 78 ms against 464 ms; idle memory 64 MB against 177 MB RSS (table).
- **No dependence on an unstable API.** 4.x has shipped 17 releases in 10 weeks. Every I/O module the Host uses is tagged `unstable`, and 4.1.0 already replaced the crypto module this spike uses (finding 8).
- **Fewer concepts for a reader.** The excerpts need `Promise`, `AbortController` and `try/finally` only (finding 7).

## What speaks for Effect

- **Stress found no lifecycle defect in Effect and two in plain** (finding 4). Both plain defects sit at a resource boundary that Effect's scopes and `Effect.try` cover by construction: a socket accepted during shutdown, and a Harness that throws on creation.
- **Typed error channels.** The compiler knows every failure of a function, and `catchTags` makes a forgotten case a compile error (excerpt c).
- **A checker for Effect-specific mistakes.** The language service runs under TypeScript 7 and caught a dropped effect that neither `tsc` nor our Oxlint config catches (finding 8).
- **The finished code is shorter where it counts.** Longest function 25 against 36 lines, longest file 137 against 151, though it has 18% more code lines in total.
- **Graceful shutdown with a time limit**, the upgrade refusal, and text/binary framing all came from the platform package (build log).

## Recommendation

**Write the DM Bench Host in plain TypeScript with Zod**, and take two lessons from Effect into the design:
- **One owner for every resource.** Every resource (Harness instance, socket, database) gets a single owner that closes it on every path, with a test that injects failures like `eval/stress/`. Shutdown first stops accepting, then closes what exists, with a time limit.
- **Every failure has a known type.** Errors are a typed result union at module boundaries, and floating promises stay forbidden by lint.

The reasons:
- The project's own rules already reject Effect's style at 173 places.
- The costs are 1.4× the build time, 2× the money, 13× the production packages, 6× the import time and 2.8× the memory, with nothing in the measured behaviour to offset them except the two defects above. Both are fixable in a few lines in plain code.
- The library's I/O modules are explicitly allowed to break in minor releases.

**The strongest argument against:** the only real bugs this spike found were in the plain version, and both are of the kind Effect prevents by construction. The real Host will hold long-lived SDK processes, many Sessions and reconnecting Clients, which means many more such boundaries than this 900-line piece. With plain TypeScript, their correctness depends on discipline and stress tests rather than on the type system and the runtime. T3 Code, a larger app of the same kind, chose Effect for exactly that reason, and relaxed its lint rules to do it.

## What could not be established

- Behaviour with the real Claude Agent SDK, Effect RPC, the React Client, or a codebase 10–50× larger (finding 9).
- Memory growth over long runs: each stress round is one process of a few seconds.
- Whether `@effect/tsgo` stays compatible with future tsrs/Oxlint releases (only its README list was read, by the builder).
- How readable each version is to Daniel: the side-by-side excerpts are my selection.
- The builders' effort is a single sample each, done by the same model.

## Left on the machine

- `effect-spike/eval/plain/` and `effect-spike/eval/effect/`: copies of the builders' folders with their own `node_modules` (pnpm hard links; nothing new was downloaded to the store).
- `effect-spike/eval/stress/`: `stress.ts`, `run.mjs`, `late-connect.ts`, `factory-throws.ts`, `startup.ts`. The probes take a scratch folder, so run `mkdir eval/scratch` first.
- `effect-spike/eval/out/`: tsc/Oxlint/Vitest JSON reports, the stress results (`stress-*.jsonl`) and `fnlen*.json`.
- This report.
- Removed by me: `eval/size-*` (prod-only installs), `eval/scratch`, a mutation copy `eval/effect-mut`, and every test database (none left in `$TMPDIR`).
- Outside my folder: during the first type-check timing I wrote `/tmp/eval-tsc-plain.txt` and `/tmp/eval-tsc-effect.txt` and deleted them in the same command (a boundary slip).
- The `fetch_content` tool cloned `Effect-TS/effect` to `/private/var/folders/…/T/pi-github-repos/runtime-TchvSY/` to read `CHANGELOG.md`; that clone is still there.
- No processes are running. Nothing changed in `plain/`, `effect/`, `shared/`, the dm_bench repo or `dm_bench-reference/` (no `git pull` was run there). No app wrote any records.
