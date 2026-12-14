# Build from scratch instead of forking T3 Code or Orca

T3 Code and Orca are MIT-licensed and already cover Milestone 1 and the milestone that brings the phone Client: a desktop app, the phone as a remote, and several Harnesses. We build DM Bench from scratch and borrow their designs instead of forking either. Daniel wants to learn the system as it grows and to own a codebase small enough to understand, and a fork would start inside a very large codebase whose upstream changes several times a day.

The phone Client has had no milestone number since 7 December 2026; until then it was milestone 2. DM Bench first covers what the Claude Code terminal does: issue #2 collects what Milestone 1 leaves out, and the issue of the phone Client (#7) is blocked by it.

The research behind this is in `docs/research/t3-code.md` and `docs/research/orca.md`.
