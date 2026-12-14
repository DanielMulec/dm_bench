import type { Action, Pause, Step } from "./plan.ts";
import { setImmediate as nextTurn, setTimeout as sleep } from "node:timers/promises";
import type { Stage } from "./stage.ts";
import { actAsClient } from "./client-acts.ts";
import { actAsHarness } from "./harness-acts.ts";

/* One step of a generated sequence: what a Client, an upgrade begun by hand or the stand-in does,
   and the pause after it. */

type UpgradeAction = Extract<Action, { readonly upgrade: true }>;

const none = 0;

const one = 1;

const turns = async (count: number): Promise<void> => {
  if (count > none) {
    await nextTurn();
    await turns(count - one);
  }
};

// A pause is "none", or a count and its unit, turns of the event loop or milliseconds.
const pauseAfter = async (pause: Pause): Promise<void> => {
  if (pause === "none") {
    return;
  }

  const [count, unit] = pause.split(" ");
  const times = Number(count);

  await (unit === "ms" ? sleep(times) : turns(times));
};

const actOnUpgrade = async (
  stage: Readonly<Stage>,
  action: UpgradeAction,
  label: string,
): Promise<void> => {
  if (action.act === "beginUpgrade") {
    await stage.upgrades.begin(label);
  } else {
    stage.upgrades.finish(label);
  }
};

// Does one step of the sequence, and pauses after it.
const perform = async (
  stage: Readonly<Stage>,
  { action, pause }: Step,
  step: number,
): Promise<void> => {
  if ("harness" in action) {
    actAsHarness(stage, action, step);
  } else if ("upgrade" in action) {
    await actOnUpgrade(stage, action, `step ${step}: ${action.act}`);
  } else {
    await actAsClient(stage, action, `step ${step}: client ${action.client} ${action.act}`);
  }

  await pauseAfter(pause);
};

// Does the steps one after the other, numbered from `first`.
const runSteps = async (
  stage: Readonly<Stage>,
  steps: readonly Step[],
  first: number,
): Promise<void> => {
  const [step = "done", ...rest] = steps;

  if (step !== "done") {
    await perform(stage, step, first);
    await runSteps(stage, rest, first + one);
  }
};

export { runSteps };
