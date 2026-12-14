import type { Plan, StoppingPlan } from "./plan.ts";
import { Recorders } from "./recorders.ts";
import { Stage } from "./stage.ts";
import { countResources } from "./resources.ts";
import { describe } from "./ledger.ts";
import { endWithStop } from "./with-stop.ts";
import { endWithoutStop } from "./without-stop.ts";
import { openStage } from "./opening.ts";
import { outcomeOf } from "#test/outcome.ts";
import { runSteps } from "./acts.ts";

/* One run of each property of the stress test, from the start of a Host to the end of everything
   the run started. A run gives what went wrong, in words; nothing when all held. Whatever
   happens, the run closes every test Client and stops the Host before it ends. */

const none = 0;

const onNewStage = async (
  plan: Readonly<Pick<Plan, "behaviour" | "clients" | "sessions">>,
  act: (stage: Readonly<Stage>) => Promise<readonly string[]>,
): Promise<readonly string[]> => {
  const stage = new Stage(await openStage(plan.sessions, plan.clients));

  stage.parts.standIn.behave(plan.behaviour);

  try {
    const problems = await act(stage);

    return [...problems, ...stage.ledger.problems];
  } finally {
    await stage.close();
  }
};

// Runs the act on a new stage, cleans up in every case, and adds what the recorders heard.
const onStage = async (
  plan: Readonly<Pick<Plan, "behaviour" | "clients" | "sessions">>,
  act: (stage: Readonly<Stage>) => Promise<readonly string[]>,
): Promise<readonly string[]> => {
  const recorders = new Recorders();
  const problems = await outcomeOf(onNewStage(plan, act));
  const heard = await recorders.stop();

  return [
    ...(problems.ok ? problems.value : [`The run failed: ${describe(problems.error)}`]),
    ...heard,
  ];
};

// A run of the first property: the sequence, then the end without a stop of the Host.
const runWithoutStop = async (plan: Plan): Promise<readonly string[]> => {
  const problems = await onStage(plan, async (stage) => {
    await runSteps(stage, plan.steps, none);

    const found = await endWithoutStop(stage);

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

    const found = await endWithStop(stage, before);

    return found;
  });

  return problems;
};

export { runWithStop, runWithoutStop };
