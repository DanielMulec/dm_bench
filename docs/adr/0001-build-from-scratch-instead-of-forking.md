# Build from scratch instead of forking T3 Code or Orca

T3 Code and Orca are MIT-licensed and already cover the first two milestones: a desktop app, the phone as a remote, and several harnesses. We build DM Bench from scratch and borrow their designs instead of forking either. Daniel wants to learn the system as it grows and to own a codebase small enough to understand, and a fork would start inside a very large codebase whose upstream changes several times a day.

The research behind this is in `docs/research/t3-code.md` and `docs/research/orca.md`.

## Note, 7 December 2026

The phone Client no longer has a milestone number. DM Bench first covers what the Claude Code terminal does; issue #2 collects what Milestone 1 leaves out, and the phone spec will be blocked by it. Where this record says "milestone 2" or "the first two milestones", read "the milestone that brings the phone Client". The decision itself is unchanged.
