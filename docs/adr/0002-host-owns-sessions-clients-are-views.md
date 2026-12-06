# The Host owns sessions and Clients are views of it

DM Bench is split into a Host, which owns every Project and Session and is the only part that talks to a Harness, and Clients that show Host state and send it requests. The desktop window is a Client even though it runs on the same machine as the Host.

An app that drives the Harness inside its own window would be simpler for milestone 1. Milestone 2 makes the phone a second Client that must always show what the desktop shows, and that holds only if the state lives in the Host. T3 Code and Orca both arrived at the same split.
