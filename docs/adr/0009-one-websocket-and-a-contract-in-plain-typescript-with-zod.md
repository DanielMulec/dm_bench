# One WebSocket between Host and Clients, with a contract in plain TypeScript and Zod

Every Client reaches the Host over one WebSocket, which the Host opens on `127.0.0.1` only, on a random port. The desktop Client, the tests and later the phone all use this one path, so that a change cannot work on one path and be missing on another.

Each message on it is defined as a Zod 4 schema in the contract package and is checked on both sides. The messages are carried by a small protocol of our own with five kinds of message: request, response, attach, snapshot and event. The Host and the contract are written in plain TypeScript, without Effect and without an RPC framework.

The WebSocket is protected from the start by a fresh secret token for each launch, a check of the Origin header when a connection is opened, a heartbeat and a largest allowed frame size. The Origin check is needed because any web page in the user's browser can try to open `ws://127.0.0.1`.

Three rules come with the choice of plain TypeScript:

1. A stress test that injects failures is a required check from the first Host ticket.
2. Background work starts in exactly one place, and that place owns its failures.
3. Failures cross module borders as typed results.

## Considered options

- **Electron's own channels for the desktop, and a WebSocket only for other Clients (Orca).** It is quicker to wire up in Electron. But the phone would then use a path that the desktop and the tests never exercise. T3 Code's own notes call a change that works on one path and is missing on another its most common defect.
- **oRPC, with the contract first.** It keeps our border rule (the Client is typed from the contract alone) and brings cancellation, typed errors and the handling of streams. Its version 2 has a wire format that does not fit version 1 and was in beta at the decision, and it puts a framework between us and the protocol. The schemas would be the same Zod schemas, so a later move is contained.
- **tRPC.** The Client's types come from the Host's router. That is an import from the Host into the Client, which our border rule forbids.
- **Effect 4 for the Host and the contract.** It was tested in a spike.

## What the spike showed

The same small piece of the Host was built twice by independent agents, once in plain TypeScript with Zod and once with Effect 4, against one shared test suite. Both ran under our strictest type check and with every Oxlint rule as an error, except one rule from each of ten pairs that contradict each other.

- Both versions passed all 45 tests and the strict type check. Neither leaked or hung in 20 rounds of the stress test.
- The only two defects were in the plain version. Stopping the Host hung when a Client connected during the stop (6 of 11 tries), and a Harness that failed when it was created brought the whole Host down. Effect prevents both kinds by the way it is built. In the plain version both were fixed in about 14 changed lines.
- The lint rule against forgotten promises did not catch the second defect.
- Effect cost more: for the builder about 1.4 times the time and twice the money (one sample each); in the Host 113 MB of packages against 8 MB, 464 ms against 78 ms to load, and 177 MB against 64 MB of memory at rest.
- Effect's style broke our lint rules at 173 places, against 4 for plain. Nothing was loosened for either version. Building on Effect would have meant asking Daniel for about three loosenings (`new-cap`, `prefer-readonly-parameter-types`, `throw-new-error`).
- Effect 4 was two months old. The modules the Host would use for input and output are marked unstable, which allows breaking changes in minor releases. Against that: the spike's code passed the step from 4.1 to 4.2.1 unchanged, the step from 4.0 to 4.1 cost seven type errors in four files, and Effect's README promises at least three years of fixes for 4.x.

The agent that measured the spike recommended plain TypeScript. The session that reviewed it agreed at first and then changed its recommendation to Effect because of the last two facts. Daniel chose plain TypeScript on 8 December 2026, with both cases before him.

## Consequences

- Where a resource is opened and closed (a Harness process, a socket, the database), plain TypeScript rests on discipline and on the stress test. Effect would have given a guarantee there. The three rules above are the answer. The first Host ticket settled how far a check enforces rules 2 and 3: two lint rules of our own, in our plugin `dm-bench`, hold them in the Host's code. `dm-bench/host-background-work-in-one-place` lets only `background/` start work that takes time, and lets only the edges that hand a promise to their caller (the start of the Host, the program and the Harness module) await it; `dm-bench/host-no-throw` refuses every `throw` and every `Promise.reject`. What the two rules cannot see is held by the review and by the stress test, and `docs/checks.md` names it.
- Zod is in the Host in any case: the Claude Agent SDK requires it.
- The protocol is a few hundred lines that can be read in full. What a framework would bring (cancellation, the handling of streams, typed errors) is ours to write.
- The phone milestone builds on this path. How a phone reaches a Host that listens on `127.0.0.1` only is decided in the phone's spec; the protocol stays the same.
- Changing the schema library later touches every file of the contract. Changing the protocol is hard once the phone exists.

The research behind this is in `docs/research/host-stack.md`, sections 3 and 4, and `docs/research/effect-spike.md`.
