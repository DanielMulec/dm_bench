import type { Harness } from "./harness.ts";

/* The Harness of the program until Claude Code is connected (ticket 4): it answers every open
   with a failure that says so, so that a prompt is answered and shown as a failure. */
const notConnected: Harness = {
  open: () => ({
    failure: { code: "harnessUnavailable", message: "Claude Code is not connected yet." },
    ok: false,
  }),
};

export { notConnected };
