/* The Host's entry point: what starts a Host, and the seam to a Harness. A test of the Host
   reaches the Host only through here, as a Client over the WebSocket and as the stand-in for a
   Harness. */

export { startHost } from "./start.ts";

export { runProgram } from "./program.ts";

export type { ProgramWorld } from "./program.ts";

export type { HostOptions, RunningHost } from "./start.ts";

export type { StopReport } from "./host/parts.ts";

export type { Limits } from "./limits.ts";

export type {
  Decision,
  Done,
  Happening,
  Harness,
  HarnessProcess,
  Prompt,
  SessionPlace,
} from "./harness/harness.ts";
