import type { Behaviour, OnClose, OnInterrupt } from "#test/stand-ins/stand-in-process.ts";
import type { Call, HowItFails } from "#test/stand-ins/failures.ts";
import {
  array,
  boolean,
  constant,
  constantFrom,
  integer,
  nat,
  oneof,
  record,
  tuple,
} from "fast-check";
import type { Arbitrary } from "fast-check";
import type { Decision } from "@dm-bench/host";
import { badReports } from "#test/stand-ins/bad-reports.ts";

/* What the stress test generates: a few Sessions, a few Clients, and one sequence of what the
   Clients and the stand-in for the Harness do, interleaved, with a short pause after each. The
   sequence is the interleaving: no scheduler reorders it. Sessions and Clients are named by
   their number, from 0. */

/* What a Client does. Every Client is connected and attached to every Session at the start; one
   that has left does nothing until it connects again. */
type ClientAct =
  | { readonly act: "answer"; readonly decision: Decision; readonly which: "newestOpen" | "oldest" }
  | { readonly act: "attach" }
  | { readonly act: "prompt" }
  | { readonly act: "stopTurn" };

// What a Client does that names no Session.
type ConnectionAct =
  | { readonly act: "connect" }
  | { readonly act: "invalidFrame" }
  | { readonly act: "leave"; readonly how: "close" | "cut" }
  | { readonly act: "settle" };

// What the stand-in does in a Session's process, when the Session has one whose output goes on.
type ProcessAct =
  | { readonly act: "ask" }
  | { readonly act: "askAgain" }
  | { readonly act: "misreport"; readonly report: string }
  | { readonly act: "burst" }
  | { readonly act: "end"; readonly failing: boolean }
  | { readonly act: "endTurn"; readonly failing: boolean }
  | { readonly act: "piece" }
  | { readonly act: "withdraw" };

/* A Client of its own that begins an upgrade request by hand, and finishes the oldest one under
   way some steps later, so that an upgrade can be under way when the Host begins to stop. */
type UpgradeAct = { readonly act: "beginUpgrade" } | { readonly act: "finishUpgrade" };

// What the stand-in does for every process.
type HarnessAct =
  | { readonly act: "behave"; readonly onClose: OnClose; readonly onInterrupt: OnInterrupt }
  | { readonly act: "failNext"; readonly call: Call; readonly how: HowItFails }
  | { readonly act: "rejectInterrupts" };

type Action =
  | (ClientAct & { readonly client: number; readonly session: number })
  | (ConnectionAct & { readonly client: number })
  | (UpgradeAct & { readonly upgrade: true })
  | (HarnessAct & { readonly harness: true })
  | (ProcessAct & { readonly harness: true; readonly session: number });

/* How long the runner waits after an action: not at all, some turns of the event loop, or some
   milliseconds. A turn lets the Host take what has arrived, such as a connection whose upgrade
   is still to come, and no more. */
type Pause = "1 ms" | "1 turn" | "2 ms" | "2 turns" | "3 ms" | "3 turns" | "none";

interface Step {
  readonly action: Action;
  readonly pause: Pause;
}

interface Plan {
  // How the stand-in's processes answer an interrupt and a close, until a step changes it.
  readonly behaviour: Behaviour;
  readonly clients: number;
  readonly sessions: number;
  readonly steps: readonly Step[];
}

// A plan with a stop of the Host: the steps before stop() is called, and those while it stops.
interface StoppingPlan {
  readonly afterTheStop: readonly Step[];
  readonly beforeTheStop: readonly Step[];
  readonly behaviour: Behaviour;
  readonly clients: number;
  readonly sessions: number;
}

/* At most 60 steps, about 30 on average. A moment where a fault shows needs several steps in
   order, such as a failure planned before a Session's first prompt, or an upgrade begun before
   the stop and finished after it; with 30 steps at most, a property met one in about 30 runs and
   missed a broken Host in about one try of twenty. A step costs far less than the start of a
   run, so longer sequences buy more of these moments in the same time than more runs would. */
const most = { clients: 3, sessions: 3, steps: 60 } as const;

const one = 1;

// Plain objects, so that a printed sequence reads as it was generated.
const plain = { noNullPrototype: true };

const two = 2;

// The ways in which a call gives back something that is no result.
const givesNoResult: readonly HowItFails[] = [
  "giveAnotherObject",
  "giveNothing",
  "giveNull",
  "giveNumber",
  "givePromise",
  "giveRejecting",
  "giveThrowingParts",
];

// An interrupt that gives back a promise that rejects later is an interrupt that rejects.
const interruptGivesNoResult = givesNoResult.filter((how) => how !== "giveRejecting");

const throws: readonly HowItFails[] = [
  "throw",
  "throwOther",
  "throwRevoked",
  "throwText",
  "throwUndescribable",
];

/* The ways a call of the stand-in can fail, but for a throw of a value that holds itself, of one
   with words far too long and of a function, which the Host's tests hold: also by a throw of a
   value whose description throws, and by giving back something that is no result; a look at a
   process's output (its happenings, their iterator), which only throws or, for the iterator,
   gives what is none; an interrupt also by a rejection or by never settling. Happenings that are
   none are left to the Host's tests: for an object without an iterator the Host reports the
   engine's words, which a run cannot foresee. */
const failNext = oneof(
  record(
    {
      act: constant("failNext"),
      call: constantFrom<Call>("answer", "close", "iterate", "open", "send"),
      harness: constant(true),
      how: constantFrom<HowItFails>("result", ...throws, ...givesNoResult),
    },
    plain,
  ),
  record(
    {
      act: constant("failNext"),
      call: constant<Call>("happenings"),
      harness: constant(true),
      how: constantFrom<HowItFails>("result", ...throws),
    },
    plain,
  ),
  record(
    {
      act: constant("failNext"),
      call: constant<Call>("interrupt"),
      harness: constant(true),
      how: constantFrom<HowItFails>(
        "hang",
        "later",
        "reject",
        "result",
        ...throws,
        ...interruptGivesNoResult,
      ),
    },
    plain,
  ),
);

const behaviours = {
  onClose: constantFrom<OnClose>("end", "askThenEnd", "never"),
  onInterrupt: constantFrom<OnInterrupt>("endTurn", "askThenEndTurn", "nothing"),
};

const harnessActions: Arbitrary<Action> = oneof(
  record({ act: constant("behave"), harness: constant(true), ...behaviours }, plain),
  { arbitrary: failNext, weight: 3 },
  record({ act: constant("rejectInterrupts"), harness: constant(true) }, plain),
);

const upgradeActions: Arbitrary<Action> = record(
  { act: constantFrom("beginUpgrade", "finishUpgrade"), upgrade: constant(true) },
  plain,
);

const badReportNames = badReports.map(({ name }) => name);

// A Session or a Client of the plan, by its number.
const numberBelow = (count: number): Arbitrary<number> => nat(count - one);

/* The stand-in asks and sends pieces most, as a Harness in a turn does; now and then a burst of
   pieces that wait all at once, as from a Harness that floods, and now and then a report that is
   not what the seam promises (bad-reports.ts), as from a Harness module that breaks its types. */
const processActions = (sessions: number): Arbitrary<Action> => {
  const session = numberBelow(sessions);

  return oneof(
    {
      arbitrary: record({ act: constant("ask"), harness: constant(true), session }, plain),
      weight: 3,
    },
    {
      arbitrary: record({ act: constant("piece"), harness: constant(true), session }, plain),
      weight: 2,
    },
    record({ act: constant("burst"), harness: constant(true), session }, plain),
    record({ act: constant("withdraw"), harness: constant(true), session }, plain),
    // An ask under the id of the newest ask, as from a Harness that asks twice with one id.
    record({ act: constant("askAgain"), harness: constant(true), session }, plain),
    record(
      {
        act: constant("misreport"),
        harness: constant(true),
        report: constantFrom(...badReportNames),
        session,
      },
      plain,
    ),
    {
      arbitrary: record(
        { act: constant("endTurn"), failing: boolean(), harness: constant(true), session },
        plain,
      ),
      weight: 2,
    },
    record({ act: constant("end"), failing: boolean(), harness: constant(true), session }, plain),
  );
};

// The Clients prompt and answer most, as a person at a window does.
const clientActions = (clients: number, sessions: number): Arbitrary<Action> => {
  const client = numberBelow(clients);
  const session = numberBelow(sessions);

  return oneof(
    {
      arbitrary: record(
        {
          act: constant("answer"),
          client,
          decision: constantFrom<Decision>("allow", "deny"),
          session,
          which: constantFrom("newestOpen", "newestOpen", "oldest"),
        },
        plain,
      ),
      weight: 3,
    },
    { arbitrary: record({ act: constant("prompt"), client, session }, plain), weight: 4 },
    { arbitrary: record({ act: constant("stopTurn"), client, session }, plain), weight: 2 },
    record({ act: constant("attach"), client, session }, plain),
    { arbitrary: record({ act: constant("connect"), client }, plain), weight: 2 },
    record({ act: constantFrom("invalidFrame", "settle"), client }, plain),
    record({ act: constant("leave"), client, how: constantFrom("close", "cut") }, plain),
  );
};

const stepsOf = (
  clients: number,
  sessions: number,
  longest: number,
): Arbitrary<readonly Step[]> => {
  const action = oneof(
    { arbitrary: clientActions(clients, sessions), weight: 3 },
    { arbitrary: upgradeActions, weight: 1 },
    { arbitrary: processActions(sessions), weight: 3 },
    { arbitrary: harnessActions, weight: 2 },
  );

  const pause = constantFrom<Pause>("none", "1 turn", "2 turns", "3 turns", "1 ms", "2 ms", "3 ms");

  return array(record({ action, pause }, plain), {
    maxLength: longest,
    size: "max",
  });
};

const counts = tuple(
  integer({ max: most.clients, min: one }),
  integer({ max: most.sessions, min: one }),
);

const planArbitrary = (): Arbitrary<Plan> =>
  counts.chain(([clients, sessions]: readonly [number, number]) =>
    record(
      {
        behaviour: record(behaviours, plain),
        clients: constant(clients),
        sessions: constant(sessions),
        steps: stepsOf(clients, sessions, most.steps),
      },
      plain,
    ),
  );

// Half the steps before the stop at most, and half while the Host stops.
const stoppingPlanArbitrary = (): Arbitrary<StoppingPlan> =>
  counts.chain(([clients, sessions]: readonly [number, number]) =>
    record(
      {
        afterTheStop: stepsOf(clients, sessions, most.steps / two),
        beforeTheStop: stepsOf(clients, sessions, most.steps / two),
        behaviour: record(behaviours, plain),
        clients: constant(clients),
        sessions: constant(sessions),
      },
      plain,
    ),
  );

export { planArbitrary, stoppingPlanArbitrary };

export type { Action, Pause, Plan, Step, StoppingPlan };
