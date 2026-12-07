# The Host owns sessions and Clients are views of it

DM Bench is split into a Host, which owns every Project and Session and is the only part that talks to a Harness, and Clients that show Host state and send it requests. The desktop window is a Client even though it runs on the same machine as the Host.

An app that drives the Harness inside its own window would be simpler for milestone 1. Milestone 2 makes the phone a second Client that must always show what the desktop shows, and that holds only if the state lives in the Host. T3 Code and Orca both arrived at the same split.

## Note, 7 December 2026

The phone Client no longer has a milestone number. DM Bench first covers what the Claude Code terminal does; issue #2 collects what Milestone 1 leaves out, and the phone spec will be blocked by it. Where this record says "milestone 2" or "the first two milestones", read "the milestone that brings the phone Client". The decision itself is unchanged.
