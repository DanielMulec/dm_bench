import type { JsonValue, SessionView } from "@dm-bench/contract";
import { differentViews, shownLateAsks, unreported } from "./checks.ts";
import type { Named } from "./slots.ts";
import type { Seen } from "./checks.ts";
import type { Stage } from "./stage.ts";
import { couldNotRead } from "#test/stand-ins/bad-reports.ts";
import { failuresOf } from "#test/host/views.ts";
import { oracles } from "./oracles.ts";

/* What both properties ask at the end of a run, of the Clients the run still holds: no failure
   went unreported, no late ask was shown, and every Client holds the observer's view of each
   Session it attached to. */

// A Client's view of one Session.
interface SeenOf extends Seen {
  readonly sessionId: string;
}

// The view each Client holds of each Session it attached to, where it can read it.
const viewsOf = (clients: readonly Named[]): readonly SeenOf[] =>
  clients.flatMap(({ client, name, sessions }) =>
    [...sessions].flatMap((sessionId) => {
      const view = client.view(sessionId);

      return view.ok ? [{ name, sessionId, view: view.value }] : [];
    }),
  );

// A view a Client attached to and cannot read is a finding of its own, also the observer's.
const unreadableViews = (clients: readonly Named[]): readonly string[] =>
  clients.flatMap(({ client, name, sessions }) =>
    [...sessions].flatMap((sessionId) => {
      const view = client.view(sessionId);

      return view.ok
        ? []
        : [`${name} cannot read its view of Session ${sessionId}: ${view.failure.message}`];
    }),
  );

const lateInputs = (stage: Readonly<Stage>): readonly JsonValue[] =>
  stage.parts.standIn.processes.flatMap(({ asks }) =>
    asks.flatMap(({ input, late }) => (late ? [input] : [])),
  );

// Each Session's view as the observer holds it, against the view of every other Client.
const viewsApart = (seen: readonly SeenOf[]): readonly string[] => {
  const observed = seen.filter(({ name }) => name === "the observer");

  return observed.flatMap(({ sessionId, view }) =>
    differentViews(
      view,
      seen.filter((other) => other.sessionId === sessionId && other.name !== "the observer"),
    ).map((name) => `${name} does not hold the observer's view of Session ${sessionId}.`),
  );
};

/* Each report the Host could not read is a line of its failure report; a bad report carries no
   words of the run that the Host could repeat, so the lines are counted. */
const unreportedMisreports = (stage: Readonly<Stage>): readonly string[] => {
  const lines = stage.parts.reported.filter((line) => line.includes(couldNotRead)).length;

  return lines >= stage.misreports
    ? []
    : [
        `Of ${stage.misreports} reports the Host could not read, its failure report named ${lines}.`,
      ];
};

/* A Session whose last process's output the Host could not read can never take a prompt again,
   by the table: the Host cannot learn that its process ended (ADR 0012). The first property lets
   such a Session, and only such a one, end without a last turn, when it shows stopNotConfirmed
   and says that it cannot go on, so that this exception hides no other way of getting stuck. */

// The words with which a Session says that it cannot go on.
const cannotGoOn = "This Session cannot go on; start a new Session.";

// Whether the Host could not read the output of the Session's last process.
const outputUnread = (stage: Readonly<Stage>, sessionId: string): boolean =>
  stage.parts.standIn.processes.findLast(({ place }) => place.sessionId === sessionId)
    ?.unreadable === true;

/* What is wrong with the view of such a Session, once no close of it is under way: it must show
   stopNotConfirmed and say that it cannot go on. */
const cannotGoOnProblem = (sessionId: string, view: SessionView | "late"): string => {
  const said =
    view !== "late" &&
    view.state === "stopNotConfirmed" &&
    failuresOf(view).some((message) => message.includes(cannotGoOn));

  return said
    ? ""
    : `Session ${sessionId}, whose output could not be read, does not say that it cannot go on: ${JSON.stringify(view)}`;
};

/* The findings common to both properties. `reports` holds what the Host reported beyond its
   failure report and the Clients, such as the reasons in a stop's report. */
const findings = (
  stage: Readonly<Stage>,
  clients: readonly Named[],
  reports: readonly string[],
): readonly string[] => {
  const seen = viewsOf(clients);
  const views: readonly SessionView[] = seen.map(({ view }) => view);

  const places = [
    ...stage.failures,
    ...views.flatMap((view) => failuresOf(view)),
    ...stage.parts.reported,
    ...reports,
  ];

  return [
    ...unreported(stage.expected, places).map((message) => `Never reported: ${message}`),
    ...unreportedMisreports(stage),
    ...shownLateAsks(lateInputs(stage), views).map(
      (input) => `A late ask was shown: ${JSON.stringify(input)}`,
    ),
    ...unreadableViews(clients),
    ...viewsApart(seen),
    ...oracles(stage),
  ];
};

export { cannotGoOnProblem, findings, outputUnread };
