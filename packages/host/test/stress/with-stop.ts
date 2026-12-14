import type { Counts } from "./resources.ts";
import type { Stage } from "./stage.ts";
import type { StopReport } from "@dm-bench/host";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { findings } from "./findings.ts";
import { hostLimits } from "./opening.ts";
import { leftOver } from "./resources.ts";
import { outcomeOf } from "#test/outcome.ts";
import { within } from "#test/host/steps.ts";

/* The end of a run of the second property, in which the Host stops at some moment of the
   sequence: stop() resolves within its limits, every connection is closed and a new one is
   refused, every process of the stand-in is confirmed ended or named in the report, and the Host
   leaves no socket and no timer behind. */

// A margin for a loaded Mac, in ms.
const margin = 1000;

// The longest a stop may take: each of its steps to its limit, and the margin.
const stopLimit = hostLimits.process + hostLimits.connections + hostLimits.work + margin;

// How long the end waits for a connection to close, or a new one to be refused.
const closeLimit = 500;

// The processes of the stand-in that are neither confirmed ended nor named in the report.
const unaccounted = (stage: Readonly<Stage>, report: StopReport): readonly string[] => {
  const named = new Set(report.sessions.notConfirmed.map(({ sessionId }) => sessionId));

  return stage.parts.standIn.processes.flatMap(({ ended, place }) =>
    ended || named.has(place.sessionId)
      ? []
      : [`A process of Session ${place.sessionId} is neither ended nor named in the report.`],
  );
};

// A connection of the run, and its close to come.
interface Closing {
  readonly closed: Readonly<Promise<"closed">>;
  readonly name: string;
}

// What is still connected after the stop: a test Client, or an upgrade begun by hand.
const stillOpen = async (stage: Readonly<Stage>): Promise<readonly string[]> => {
  const clients = await stage.clients();
  const upgrades = await stage.upgrades.all();

  const named: readonly Closing[] = [
    ...clients.map(({ client, name }) => ({ closed: client.closed(), name })),
    ...upgrades.map(({ closed }) => ({ closed, name: "An upgrade begun by hand" })),
  ];

  const outcomes = await Promise.all(
    named.map(async ({ closed, name }: Closing) => {
      const outcome = await within(closeLimit, closed, "open");

      return outcome === "closed" ? "" : `${name} is still connected after the stop.`;
    }),
  );

  return outcomes.filter((problem) => problem !== "");
};

const newConnection = async (stage: Readonly<Stage>): Promise<readonly string[]> => {
  const connecting = outcomeOf(connectTestClient(stage.parts.host.url));
  const outcome = await within(closeLimit, connecting, "late" as const);

  if (outcome === "late") {
    return ["A connection after the stop got no answer."];
  }

  if (outcome.ok) {
    await outcome.value.leave();

    return ["The Host accepted a connection after its stop."];
  }

  return [];
};

const endWithStop = async (stage: Readonly<Stage>, before: Counts): Promise<readonly string[]> => {
  const report = await within(stopLimit, stage.stop(), "late" as const);

  if (report === "late") {
    return [`stop() did not resolve within ${stopLimit} ms.`];
  }

  await stage.ledger.settled(closeLimit);

  const reasons = report.sessions.notConfirmed.map(({ reason }) => reason);
  const clients = await stage.clients();
  const open = await stillOpen(stage);
  const accepted = await newConnection(stage);
  const left = await leftOver(before, closeLimit);

  return [
    ...(report.took <= stopLimit ? [] : [`The report says the stop took ${report.took} ms.`]),
    ...open,
    ...accepted,
    ...unaccounted(stage, report),
    ...left.map((kind) => `Left after the stop: ${kind}`),
    ...findings(stage, clients, [...reasons, ...report.unsettled]),
  ];
};

export { endWithStop };
