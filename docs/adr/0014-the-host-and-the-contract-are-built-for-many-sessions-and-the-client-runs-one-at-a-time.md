# The Host and the contract are built for many Sessions, and the Client runs one at a time in Milestone 1

In the Host and the contract, one Session is one Claude Code process, every message between Host and Client names its Session, and the Client keeps its state per Session. This holds from the first ticket, although the Client of Milestone 1 runs one Session at a time: while one Session is running or waiting for an answer, the Bench starts no turn in another and says which Session is busy. Daniel agreed to this on 10 December 2026.

The two halves have different reasons. The Host and the contract are built for many because Daniel's condition for the smaller Milestone 1 is that no heavy refactor is needed after it, and the vision asks for Sessions that run in parallel. The Client runs one at a time because Milestone 1 leaves out two pieces of screen work: the sidebar's display of each Session's state, and running Sessions side by side. Both come in the first later step (#3).

## What was checked

On 6 December 2026, through the SDK, each query started exactly one `claude` process. It stayed alive between turns and while idle, ran subagents inside itself and started its own copies of the user's MCP servers. In short Sessions that process used 292 to 337 MB of memory. Memory over a long Session was not measured. Anthropic's guidance is about 1 GB per running process.

## Considered options

- **A Host and a contract for one Session, widened in the later step.** Less to build now. If its messages did not name their Session, the name would have to be added to every message later, in a Host and a Client already built without it. That is the kind of rework Daniel's condition is meant to avoid. This is the spec's assessment and not a measurement: nothing is built yet.
- **Many Sessions in the Client too.** The Host is built for it. What Milestone 1 leaves out is on the screen: the sidebar's display of each Session's state, and running Sessions side by side. That is the work of #3.

## Consequences

- A reader finds a Host that can run many Sessions and a window that refuses a second one. The refusal is the Client's rule for Milestone 1 and no limit of the Host. The Host sets no limit on the number of running Sessions.
- A Session whose turn was interrupted is free. A Session whose process is closing, or whose stop is not confirmed, still counts as busy (#44, ADR 0012).
- In Milestone 1 no window runs several Sessions at once, so "built for many" is measured without one: #44 measures the store with many Sessions writing at once while one answer streams, and closes the open point of ADR 0007 with the result.
- Each running Session costs one Claude Code process with its own copies of the user's MCP servers. How many Sessions a Mac carries at once is not measured, and the Host has no limit for it.

The decision is in issue 1, "Many Sessions from the start" and "Memory", and in its comment of 10 December 2026. The facts are in `docs/research/claude-code-terminal-check.md`, findings S10 and S11.
