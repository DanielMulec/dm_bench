# The Host owns sessions and Clients are views of it

DM Bench is split into a Host, which owns every Project and Session and is the only part that talks to a Harness, and Clients that show Host state and send it requests. The desktop window is a Client even though it runs on the same machine as the Host.

An app that drives the Harness inside its own window would be simpler for Milestone 1. The milestone that brings the phone Client (#7) makes the phone a second Client that must always show what the desktop shows, and that holds only if the state lives in the Host. T3 Code and Orca both arrived at the same split.

The phone Client has had no milestone number since 7 December 2026; until then it was milestone 2. DM Bench first covers what the Claude Code terminal does: issue #2 collects what Milestone 1 leaves out, and the issue of the phone Client is blocked by it.

## Who stops the Host

A Client cannot stop the Host: the contract has no message for it. Clients stop turns, not the Host. The Host is stopped by whoever started it: the app, which starts and stops the Host program, and in a test the code that called the Host's entry point. The program also stops on SIGTERM and SIGINT, the signals with which the system or a terminal asks a program to end, and at the end of its standard input, which comes when the program that started it has gone.

A stop by message would let every connected view end the work of every other, and its response could say only that the stop began, because the Host closes its connections before the stop is finished. A later story that needs a stop from a Client has to say who may send it, what warning comes first, and what the response means.

The first Host ticket (#26) says that a test, "acting as a Client", can "stop the Host", and this was read two ways. It means: the test stops the Host through the entry point, and acts on Sessions only as a Client and as the stand-in. On 14 December 2026 Daniel left this reading to the lead of that ticket and a second model (GPT-6.3 Astra). Each formed a view apart, and they agreed.
