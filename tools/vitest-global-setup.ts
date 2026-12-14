import type { Project } from "./test-watchdog.ts";
import { checkRunningNode } from "./running-node.ts";
import { watchForStall } from "./test-watchdog.ts";

/* A run in which no test has ended for this long holds a test that never hands control back. No
   test may take longer than Vitest's `testTimeout` of 5 seconds, nor a hook longer than its
   `hookTimeout` of 10 seconds, so a minute leaves room for a Mac under load. */
const stallLimit = 60_000;

/* Vitest runs this once before any test, in its main process. It stops the run on a Node of
   another major version, and then watches the run for a test that never ends. */
const setup = async (project: Project): Promise<() => void> => {
  const verdict = await checkRunningNode();

  if (!verdict.matches) {
    throw new Error(verdict.message);
  }

  return watchForStall(project, stallLimit);
};

export { setup };
