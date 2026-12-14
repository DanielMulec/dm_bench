import type { Plan } from "./plan.ts";
import { Recorders } from "./recorders.ts";
import { Stage } from "./stage.ts";
import { describe } from "./ledger.ts";
import { openStage } from "./opening.ts";
import { outcomeOf } from "#test/outcome.ts";

/* A run of the stress test on a stage of its own: the stage opens, the run acts, and whatever
   happens the stage closes, every test Client and the Host with it; the recorders listen from
   the start to the end. */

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

export { onStage };
