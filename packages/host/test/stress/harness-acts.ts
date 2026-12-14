import type { Action } from "./plan.ts";
import type { Stage } from "./stage.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import { badReports } from "#test/stand-ins/bad-reports.ts";

/* What the stand-in for the Harness does in a generated step: in the last process of a Session,
   while that process's output goes on, or for every process. A failure it reports in words of
   its own is one the Host must report. */

/* The words of a failure the run makes the stand-in report at a step. The full stop ends the
   number, so that the words of step 1 are not found in those of step 10. */
const failureAt = (act: string, step: number): string => `${act} failure at step ${step}.`;

type HarnessAction = Extract<Action, { readonly harness: true }>;

type ProcessAction = Extract<HarnessAction, { readonly session: number }>;

const badReportsByName = new Map(badReports.map((bad) => [bad.name, bad]));

// An id the stand-in never asked under.
const neverAsked = "never-asked";

const newest = -1;

/* The pieces of a burst: several times as many as the Host takes from one stream before other
   events get their turn, so that Clients and the stop act between the parts of a burst. */
const burstPieces = 300;

/* The process ends its turn or its output, with a failure in the run's words if the step says
   so, which the Host must then report. */
const end = (
  stage: Readonly<Stage>,
  process: Readonly<StandInProcess>,
  {
    act,
    failing,
    step,
  }: Extract<ProcessAction, { readonly failing: boolean }> & {
    readonly step: number;
  },
): void => {
  const failure = failureAt(act, step);

  if (failing) {
    stage.expect(failure);
    process[act](failure);
  } else {
    process[act]();
  }
};

// Many pieces wait in the output at once.
const burst = (process: Readonly<StandInProcess>, step: number): void => {
  for (const text of Array.from({ length: burstPieces }, () => `burst at step ${step} `)) {
    process.piece(text);
  }
};

// The process reports a bad report by its name, which the Host must not take and must report.
const misreport = (
  stage: Readonly<Stage>,
  process: Readonly<StandInProcess>,
  name: string,
): void => {
  const bad = badReportsByName.get(name);

  if (bad) {
    stage.misreported();
    process.report(bad.report(), bad.endsTurn);
  }
};

const actInProcess = (stage: Readonly<Stage>, action: ProcessAction, step: number): void => {
  const process = stage.processOf(stage.sessionId(action.session));

  if (process === "none") {
    return;
  }

  if (action.act === "ask" || action.act === "askAgain") {
    process.ask("Write", { step }, action.act === "askAgain");
  } else if (action.act === "piece") {
    process.piece(`piece at step ${step}`);
  } else if (action.act === "burst") {
    burst(process, step);
  } else if (action.act === "withdraw") {
    process.withdraw(process.asks.at(newest)?.askId ?? neverAsked);
  } else if (action.act === "misreport") {
    misreport(stage, process, action.report);
  } else {
    end(stage, process, { ...action, step });
  }
};

const actAsHarness = (stage: Readonly<Stage>, action: HarnessAction, step: number): void => {
  if ("session" in action) {
    actInProcess(stage, action, step);
  } else if (action.act === "behave") {
    stage.parts.standIn.behave(action);
  } else if (action.act === "failNext") {
    stage.parts.standIn.failNext(action.call, action.how);
  } else {
    stage.releaseInterrupts();
  }
};

export { actAsHarness, failureAt };
