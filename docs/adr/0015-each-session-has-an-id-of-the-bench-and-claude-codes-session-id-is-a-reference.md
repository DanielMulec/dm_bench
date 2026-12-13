# Each Session has an id of the Bench, and Claude Code's session id is a reference in its record

The Bench issues the id of each Session. Claude Code's own session id is stored in the Session's record as a reference and is used to resume. The record also names its Harness. The Bench's id is what identifies a Session in the Bench.

Claude Code already gives every session an id, and using that id as the Session's own would mean one id fewer. The Bench keeps an id of its own because a Session belongs to the Bench and not to one Harness: the vision asks for Sessions in other Harnesses, and for switching the Harness inside a Session. A Session's identity would otherwise be the id of one Harness session, in a record that must later refer to several.

T3 Code and Orca do the same. T3 Code's rule is "App IDs are primary; provider IDs are refs": a thread with T3 Code's own id maps to one or more provider threads that hold the Harness's id. Orca's session record has its own `sessionId`, the provider's name and a chain of the Harness's ids, of which the head is the one to resume.

## What was checked

On 6 December 2026, through the SDK, Claude Code's session id came on the `system/init` message and on every message after it. Resuming by it worked from the terminal and from the SDK, and kept the same id both ways. With the kind of input the Bench uses, one that stays open during a turn, no `system/init` came before the first prompt. The SDK's option that sets the id up front was not tried, and whether another answer before the first prompt carries the id was not looked at.

## Considered options

- **Claude Code's session id as the Session's id.** One id fewer. It ties the record's key to one Harness. And in the check, with the Bench's kind of input, the message that reports the id did not come before the first prompt. Whether the Host can have the id earlier is not known.
- **A record with one entry for each Harness session from the start**, as T3 Code and Orca have it. This is the shape that switching the Harness inside a Session needs. Milestone 1 has one Harness and no switching, so the record holds one reference. The wider shape comes with the second Harness (#6).

## Consequences

- Switching the Harness inside a Session is not covered. The record will then need an entry for each Harness session. That change is known and accepted (issue 1, "What this rests on"). The store has numbered migrations from its first ticket (ADR 0007).
- A Session that runs from start to end in a later Harness fits the record as it is, because the record names its Harness.
- The Bench shows a Session's Claude Code session id, so that the terminal can resume the Session by it (story 18). The Bench's own id is not what the terminal knows.
- `docs/research/host-stack.md`, section 2, recommends that each stored message carries both: the Bench's id of its Session, and the Harness's session id it came from. The ticket that builds the store decides it.
- The first ticket that keeps a Session builds the record (#35).

The decision is in issue 1, "The Bench owns the Session record", and in its comment of 7 December 2026. The facts are in `docs/research/claude-code-terminal-check.md`, findings S1 and S5, `docs/research/t3-code.md` and `docs/research/orca.md`.
