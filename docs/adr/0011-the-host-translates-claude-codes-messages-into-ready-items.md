# The Host translates Claude Code's messages into ready items for the Clients

The Host turns Claude Code's messages into what the window shows. A part of the Harness module does this and nothing else. The Host sends each Client ready items, such as a text, a tool call or a file edit. The contract describes these items and not Claude Code's own message shapes. Daniel agreed to this on 11 and 12 December 2026.

The translation reads the stored messages, which stay unchanged (ADR 0008). A better translation later therefore also applies to old Sessions. The Harness module is the Host's only way to Claude Code, and only it imports the SDK. With the translation inside it, the knowledge of Claude Code's message shapes stays in one known place, and a Client is typed from the contract alone (ADR 0009).

T3 Code and Orca also translate in the process that owns the sessions. In T3 Code the apps never see a provider's name, only declared capabilities. Orca adapts each provider into one wire model in its main process. Both store the translated form. DM Bench stores the original and translates it on the way out.

## Considered options

- **The Client translates.** Until 11 December the spec did not say where Claude Code's messages become what the window shows, and the research pointed two ways. The Host research recommended view items "computed in the Host" (`docs/research/host-stack.md`, section 2). The Client research recommended to "map the Host's Claude Code messages to our own view model" in the Client, and ADR 0006 said at that time that the Client maps the Host's messages to a view model of its own. The contract would then carry Claude Code's message shapes, and every Client, the phone included, would depend on them. The spec asks for the opposite: knowledge of Claude Code sits in a part named for it and is not spread through general code (story 68).

The sources name no other option for the place of the translation.

## Consequences

- How the half-finished pieces of a streaming answer translate is not known. The first conversation ticket (#27) builds it for plain text from end to end.
- The translation sits on the path of every streamed piece. The spec limits that path: a piece is on screen at most 40 ms after the Host received it from Claude Code, and the Host passes each piece on at once. On 11 December a stand-in, not the Bench, measured the way through a second program and a WebSocket on `127.0.0.1`: it added 0.3 ms as the typical value and under 1 ms for 99 of 100 pieces. The time of the translation itself is not measured.
- A Client draws from the items. The view model of ADR 0006 is built from them, not from Claude Code's messages.
- Some knowledge of Claude Code can still be needed outside the Host, for example to draw a file edit. It sits in a part named for it.
- The completed content and the past decisions that a Client was shown live must equal what it gets from the store after a restart. Lines that only exist while a turn runs are not compared. A test checks this for every recording (#35).
- Milestone 1 designs no generic interface for several Harnesses; that waits for the second Harness. A bounded refactor when it comes is known and accepted.

The research behind this is in `docs/research/host-stack.md`, section 2, and `docs/research/client-stack.md`, section 3.
