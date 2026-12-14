import { describe, expect, it } from "vitest";
import { planArbitrary, stoppingPlanArbitrary } from "./plan.ts";
import { runWithStop, runWithoutStop } from "./run.ts";
import { stressProperty } from "./property.ts";

/* The stress test of the Host (ticket 3, criteria 8 to 10). It acts only as Clients over the
   WebSocket and as the stand-in for the Harness, and holds two properties apart: after any
   sequence without a stop of the Host, every Session can run a complete turn; and a stop of the
   Host at any moment of any sequence ends within its limits and leaves nothing open. In both,
   every request gets its answer or its connection closes, nothing is left unhandled, no failure
   goes unreported, and every Client holds the observer's view.

   Each property has a limit of real time below the limit of the test around it, so that a run
   that hangs fails with its seed and its sequence, which Vitest's own limit would not print: the
   property's 15 s, and the up to 9 s that the run in flight then needs to end, within the
   test's 25 s. */

const propertyLimit = 15_000;

const testLimit = 25_000;

describe("the Host under any sequence of Clients and a failing Harness", () => {
  it(
    "lets every Session run a complete turn afterwards, when it does not stop",
    async () => {
      expect.hasAssertions();

      const report = await stressProperty(planArbitrary(), runWithoutStop, {
        runs: 100,
        time: propertyLimit,
      });

      expect(report).toBe("");
    },
    testLimit,
  );

  it(
    "stops at any moment within its limits and leaves nothing open",
    async () => {
      expect.hasAssertions();

      const report = await stressProperty(stoppingPlanArbitrary(), runWithStop, {
        runs: 100,
        time: propertyLimit,
      });

      expect(report).toBe("");
    },
    testLimit,
  );
});
