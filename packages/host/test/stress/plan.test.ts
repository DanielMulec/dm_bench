import type { Action, Step, StoppingPlan } from "./plan.ts";
import { describe, expect, it } from "vitest";
import { planArbitrary, stoppingPlanArbitrary } from "./plan.ts";
import { badReports } from "#test/stand-ins/bad-reports.ts";
import { sample } from "fast-check";

/* The generator of the stress test: it names only Sessions and Clients the plan has, stops the
   Host anywhere in the sequence, and over many plans makes every move that the ticket asks for. */

// Fixed seeds, so that this test of the generator itself sees the same plans each time.
const plans = sample(planArbitrary(), { numRuns: 300, seed: 26 });

const stoppingPlans = sample(stoppingPlanArbitrary(), { numRuns: 300, seed: 27 });

const stepsOf = (plan: StoppingPlan): readonly Step[] => [
  ...plan.beforeTheStop,
  ...plan.afterTheStop,
];

const allPlans = [...plans, ...stoppingPlans.map((plan) => ({ ...plan, steps: stepsOf(plan) }))];

const none = 0;

const most = 3;

const namesOnlyWhatThePlanHas = ({
  clients,
  sessions,
  steps,
}: (typeof allPlans)[number]): boolean =>
  steps.every(
    ({ action }) =>
      (!("client" in action) || action.client < clients) &&
      (!("session" in action) || action.session < sessions),
  );

// What tells apart the kinds of one action, or nothing.
const detailOf = (action: Action): string => {
  if ("call" in action) {
    return `${action.call} ${action.how}`;
  }

  if ("onClose" in action) {
    return `${action.onClose} ${action.onInterrupt}`;
  }

  if ("report" in action) {
    return action.report;
  }

  if ("decision" in action) {
    return `${action.decision} ${action.which}`;
  }

  return "how" in action ? action.how : "";
};

// One word for each kind of action, with what tells it apart.
const kindOf = (action: Action): string => {
  if ("failing" in action) {
    return action.failing ? `${action.act} failing` : action.act;
  }

  const detail = detailOf(action);

  return detail === "" ? action.act : `${action.act} ${detail}`;
};

const kindsMade = new Set(
  allPlans.flatMap(({ steps }) => steps.map(({ action }) => kindOf(action))),
);

const asked = [
  "connect",
  "beginUpgrade",
  "finishUpgrade",
  "leave close",
  "leave cut",
  "attach",
  "prompt",
  "answer allow newestOpen",
  "answer allow oldest",
  "answer deny newestOpen",
  "answer deny oldest",
  "stopTurn",
  "invalidFrame",
  "settle",
  "piece",
  "burst",
  "ask",
  "askAgain",
  "withdraw",
  "endTurn",
  "endTurn failing",
  "end",
  "end failing",
  "rejectInterrupts",
  "failNext open throw",
  "failNext send result",
  "failNext answer throwText",
  "failNext close throwOther",
  "failNext interrupt hang",
  "failNext interrupt reject",
  "failNext interrupt later",
  "failNext answer throwUndescribable",
  "failNext interrupt throwRevoked",
  "failNext happenings throw",
  "failNext iterate throwText",
  "failNext send giveNothing",
  "failNext open giveNull",
  "failNext answer giveNumber",
  "failNext close giveAnotherObject",
  "failNext iterate givePromise",
  "failNext send giveRejecting",
  "failNext interrupt giveThrowingParts",
  "failNext interrupt giveNothing",
  ...["end", "askThenEnd", "never"].flatMap((onClose) =>
    ["endTurn", "askThenEndTurn", "nothing"].map(
      (onInterrupt) => `behave ${onClose} ${onInterrupt}`,
    ),
  ),
  ...badReports.map(({ name }) => `misreport ${name}`),
];

// Where the stops of the plans fall: before every step, between steps, after every step.
const stopsFall = {
  afterAll: stoppingPlans.some(
    (plan) => plan.afterTheStop.length === none && plan.beforeTheStop.length > none,
  ),
  atStart: stoppingPlans.some(
    (plan) => plan.beforeTheStop.length === none && plan.afterTheStop.length > none,
  ),
  between: stoppingPlans.some(
    (plan) => plan.beforeTheStop.length > none && plan.afterTheStop.length > none,
  ),
};

describe("the plans of the stress test", () => {
  it("name only the Sessions and Clients they have", () => {
    expect.hasAssertions();
    expect(allPlans.filter((plan) => !namesOnlyWhatThePlanHas(plan))).toStrictEqual([]);
  });

  it("make every move the ticket asks for", () => {
    expect.hasAssertions();
    expect(asked.filter((kind) => !kindsMade.has(kind))).toStrictEqual([]);
  });

  it("have many Sessions and Clients at once, and stop the Host before, between and after the steps", () => {
    expect.hasAssertions();
    expect({
      ...stopsFall,
      manyClients: allPlans.some(({ clients }) => clients === most),
      manySessions: allPlans.some(({ sessions }) => sessions === most),
    }).toStrictEqual({
      afterAll: true,
      atStart: true,
      between: true,
      manyClients: true,
      manySessions: true,
    });
  });
});
