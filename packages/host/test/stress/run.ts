import type { Plan, StoppingPlan } from "./plan.ts";
import { countResources, leftOver } from "./resources.ts";
import { endWithStop } from "./with-stop.ts";
import { endWithoutStop } from "./without-stop.ts";
import { onStage } from "./on-stage.ts";
import { runSteps } from "./acts.ts";
import { waits } from "./opening.ts";
import { within } from "#test/host/steps.ts";

/* One run of each property of the stress test, from the start of a Host to the end of everything
   the run started. A run gives what went wrong, in words; nothing when all held. Whatever
   happens, the run closes every test Client and stops the Host before it ends. */

const none = 0;

// The end of a run, within its limit, so that a Host that hangs fails the run instead of stalling it.
const ended = async (end: Readonly<Promise<readonly string[]>>): Promise<readonly string[]> => {
  const found = await within(waits.end, end, "late" as const);

  return found === "late" ? [`The end of the run did not finish within ${waits.end} ms.`] : found;
};

// A run of the first property: the sequence, then the end without a stop of the Host.
const runWithoutStop = async (plan: Plan): Promise<readonly string[]> => {
  const problems = await onStage(plan, async (stage) => {
    await runSteps(stage, plan.steps, none);

    const found = await ended(endWithoutStop(stage));

    return found;
  });

  return problems;
};

// A run of the second property: the steps before the stop, stop(), the steps while it stops.
const runWithStop = async (plan: StoppingPlan): Promise<readonly string[]> => {
  const before = countResources();

  const problems = await onStage(plan, async (stage) => {
    await runSteps(stage, plan.beforeTheStop, none);
    stage.beginStop();
    await runSteps(stage, plan.afterTheStop, plan.beforeTheStop.length);

    const found = await ended(endWithStop(stage));
    const left = await leftOver(before, waits.one);

    return [...found, ...left.map((kind) => `Left after the stop: ${kind}`)];
  });

  return problems;
};

export { runWithStop, runWithoutStop };
