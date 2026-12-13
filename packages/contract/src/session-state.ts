import { z } from "zod";

/* The state of a Session as a Client shows it. "stopping" and "stopNotConfirmed" still count as
   busy: a stop that is not confirmed is never shown as a finished one (ADR 0012, ADR 0014). The
   Host's lifecycle table (ticket 3) owns this list and changes it with its own tests. */
const sessionStateSchema = z.enum([
  "ready",
  "running",
  "waitingForAnswer",
  "stopping",
  "stopNotConfirmed",
]);

type SessionState = z.infer<typeof sessionStateSchema>;

export { sessionStateSchema };

export type { SessionState };
