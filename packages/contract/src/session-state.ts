import { z } from "zod";

/* The state of a Session as a Client shows it. "stopping" waits for an interrupted turn to end,
   "closing" for the Harness process to be confirmed ended. Both and "stopNotConfirmed" still
   count as busy: a stop that is not confirmed is never shown as a finished one (ADR 0012,
   ADR 0014). The Host's lifecycle table (docs/host-lifecycle.md) says which of its own phases
   each state shows, and changes this list with its own tests. */
const sessionStateSchema = z.enum([
  "ready",
  "running",
  "waitingForAnswer",
  "stopping",
  "closing",
  "stopNotConfirmed",
]);

type SessionState = z.infer<typeof sessionStateSchema>;

export { sessionStateSchema };

export type { SessionState };
