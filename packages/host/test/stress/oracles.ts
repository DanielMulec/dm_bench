import type { Answered, Stage } from "./stage.ts";
import type { Handed, StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import type { SessionView } from "@dm-bench/contract";
import { hello } from "#test/host/views.ts";
import { isDeepStrictEqual } from "node:util";

/* What the Host did, held against what was handed to it, not only Client against Client: the text
   of each turn that ended is what the stand-in handed over; what reached the stand-in is what the
   Clients sent; and each answer has a code the lifecycle table allows for the state the Session
   showed when the answer came. Each gives what it found wrong. */

type ShownState = SessionView["state"];

/* The codes the table's cells give each request, by the state the Session shows when the answer
   comes. The Host sends a step's change of state after its answer, so that is the state the
   Session was in when it took the request; a stopTurn that waits is answered when its stop ends,
   in the state of the stop. Any request may get hostStopping once stop() was called, and lose its
   answer with its connection. */
const allowed: Readonly<
  Record<Answered["method"], Readonly<Record<ShownState, readonly string[]>>>
> = {
  answerPermission: {
    closing: ["requestNotOpen"],
    ready: ["requestNotOpen"],
    running: ["requestNotOpen"],
    stopNotConfirmed: ["requestNotOpen"],
    stopping: ["requestNotOpen"],
    waitingForAnswer: ["ok", "harnessUnavailable", "requestNotOpen"],
  },
  sendPrompt: {
    closing: ["sessionBusy"],
    ready: ["ok", "harnessUnavailable"],
    running: ["sessionBusy"],
    stopNotConfirmed: ["sessionBusy"],
    stopping: ["sessionBusy"],
    waitingForAnswer: ["sessionBusy"],
  },
  stopTurn: {
    closing: ["ok", "stopNotConfirmed"],
    ready: ["ok"],
    running: [],
    stopNotConfirmed: ["ok", "stopNotConfirmed"],
    stopping: ["ok", "stopNotConfirmed"],
    waitingForAnswer: [],
  },
};

const lost = "connectionClosed";

const codeAllowed = ({ code, method, state, stopCalled }: Answered): boolean =>
  code === lost ||
  (code === "hostStopping" && stopCalled) ||
  state === "unknown" ||
  allowed[method][state].includes(code);

// Each answer whose code no cell of the table gives in the state the Session showed.
const wrongCodes = (stage: Readonly<Stage>): readonly string[] =>
  stage.answered.flatMap((answered) =>
    codeAllowed(answered)
      ? []
      : [
          `${answered.method} on Session ${answered.sessionId} got ${answered.code} while it showed ${answered.state}.`,
        ],
  );

const processesOf = (
  stage: Readonly<Stage>,
  sessionId: string,
): readonly Readonly<StandInProcess>[] =>
  stage.parts.standIn.processes.filter(({ place }) => place.sessionId === sessionId);

/* A turn as the stand-in handed it over: the pieces from the prompt to the turn's end, and the
   pieces handed over since the turn before, which the Host dropped as coming outside a turn, but
   of which the last ones may have been taken in this turn: a piece is handed over a few
   microtasks before the Host takes it, and a prompt can come in between. */
interface HandedTurn {
  readonly lead: readonly string[];
  readonly pieces: readonly string[];
}

// Reads a process's record into the turns the stand-in ended: a turn not ended has no complete text.
class TurnReader {
  public readonly turns: HandedTurn[] = [];

  #between: string[] = [];

  #turn: { readonly lead: readonly string[]; readonly pieces: string[] } | "none" = "none";

  public take(entry: Handed): void {
    if (entry === "send") {
      this.#turn = { lead: this.#between, pieces: [] };
      this.#between = [];
    } else if (entry === "turnEnd" || entry === "end") {
      this.#end();
    } else if (this.#turn === "none") {
      this.#between.push(entry.piece);
    } else {
      this.#turn.pieces.push(entry.piece);
    }
  }

  #end(): void {
    if (this.#turn !== "none") {
      this.turns.push(this.#turn);
    }

    this.#turn = "none";
    this.#between = [];
  }
}

const turnsOf = (handed: readonly Handed[]): readonly HandedTurn[] => {
  const reader = new TurnReader();

  for (const entry of handed) {
    reader.take(entry);
  }

  return reader.turns;
};

// The turns of a Session that the stand-in ended, in order.
const handedTurns = (stage: Readonly<Stage>, sessionId: string): readonly HandedTurn[] =>
  processesOf(stage, sessionId).flatMap(({ handed }) => turnsOf(handed));

// The texts a turn's item may hold: its pieces after the last few of its lead, if any.
const possibleTexts = ({ lead, pieces }: HandedTurn): readonly string[] =>
  [
    ...lead.map((_piece, from) => [...lead.slice(from), ...pieces].join("")),
    pieces.join(""),
  ].filter((text) => text !== "");

// The complete texts of a Session as the observer holds them, in their order.
const completeTexts = (stage: Readonly<Stage>, sessionId: string): readonly string[] => {
  const view = stage.parts.observer.view(sessionId);
  const items = view.ok ? view.value.items : [];

  return items
    .toSorted((one, other) => one.position - other.position)
    .flatMap((item) => (item.type === "text" && item.complete ? [item.text] : []));
};

const none = 0;

/* Each complete text item of a Session is the text of a turn the stand-in ended, in order: every
   piece from the prompt to the turn's end, in order, none lost, none added, none moved; a turn
   without pieces has no item. Only the last pieces before the prompt may also be in it. Once the
   Host has begun to stop, a turn may end after the observer's connection was closed, so that the
   observer never sees its text completed: then a turn may have no complete text, but a text it
   has must still be its own. */
const textsNotHandedOver = (stage: Readonly<Stage>, sessionId: string): readonly string[] => {
  const left = [...completeTexts(stage, sessionId)];
  const wrong: string[] = [];

  for (const turn of handedTurns(stage, sessionId)) {
    const next = left.at(none) ?? "none";

    if (possibleTexts(turn).includes(next)) {
      left.shift();
    } else if (turn.pieces.length > none && !stage.stopCalled) {
      wrong.push(`${JSON.stringify(turn)} became ${JSON.stringify(next)}`);
    }
  }

  const found = [...wrong, ...left.map((text) => `${JSON.stringify(text)} is no turn's`)];

  return found.length === none
    ? []
    : [
        `Session ${sessionId}: its texts are not the turns the stand-in handed over: ${found.join("; ")}`,
      ];
};

// The process that asked for the request a Session shows under this id, found by the ask's input.
const askOf = (
  stage: Readonly<Stage>,
  sessionId: string,
  requestId: string,
): { readonly askId: string; readonly process: Readonly<StandInProcess> } | "none" => {
  const view = stage.parts.observer.view(sessionId);
  const items = view.ok ? view.value.items : [];

  const item = items.find(
    (shown) => shown.type === "permissionRequest" && shown.requestId === requestId,
  );

  if (item?.type !== "permissionRequest") {
    return "none";
  }

  const process = processesOf(stage, sessionId).find(({ asks }) =>
    asks.some(({ input }) => isDeepStrictEqual(input, item.input)),
  );

  const ask = process?.asks.find(({ input }) => isDeepStrictEqual(input, item.input));

  return process && ask ? { askId: ask.askId, process } : "none";
};

const answersOf = (stage: Readonly<Stage>, sessionId: string): readonly Answered[] =>
  stage.answered.filter(
    (answered) => answered.method === "answerPermission" && answered.sessionId === sessionId,
  );

/* Each answer a Client was told was taken reached the stand-in, with its decision, for the ask of
   its own request; and each allow the stand-in got was sent as an allow for that ask by a Client
   whose answer was taken or lost with its connection. The Host's own denies are not held here. */
const decisionsApart = (stage: Readonly<Stage>, sessionId: string): readonly string[] => {
  const sent = answersOf(stage, sessionId);

  const notReached = sent.flatMap(({ code, decision, requestId = "" }) => {
    const ask = code === "ok" ? askOf(stage, sessionId, requestId) : "none";

    return ask === "none" ||
      ask.process.answers.some((got) => isDeepStrictEqual(got, { askId: ask.askId, decision }))
      ? []
      : [
          `The answer ${decision} to ${requestId} of Session ${sessionId} was taken but never reached the stand-in.`,
        ];
  });

  const allowedBy = new Set(
    sent.flatMap(({ code, decision, requestId = "" }) => {
      const ask =
        decision === "allow" && (code === "ok" || code === lost)
          ? askOf(stage, sessionId, requestId)
          : "none";

      return ask === "none" ? [] : [ask];
    }),
  );

  const unsent = processesOf(stage, sessionId).flatMap((process) =>
    process.answers.flatMap(({ askId, decision }) =>
      decision === "allow" &&
      ![...allowedBy].some((ask) => ask.process === process && ask.askId === askId)
        ? [`The stand-in got an allow for ${askId} of Session ${sessionId} that no Client sent.`]
        : [],
    ),
  );

  /* An ask is decided one way, also when the Harness asked twice with one id: an allow never
     follows a deny for it, nor a deny an allow. And when one deny answered two asks under an id,
     no allow follows it under that id in the same turn, since the Harness cannot tell which ask
     the deny answered. */
  // Each process's wrong decisions, read once: reading them looks through all its asks.
  const wrong = processesOf(stage, sessionId).map(({ wrongDecisions }) => wrongDecisions);

  const bothWays = wrong.flatMap(({ answeredBothWays }) =>
    answeredBothWays.map(
      (askId) =>
        `The stand-in got an allow and a deny for one ask, ${askId} of Session ${sessionId}.`,
    ),
  );

  const afterDeniedTogether = wrong.flatMap(({ allowedAfterDeniedTogether }) =>
    allowedAfterDeniedTogether.map(
      (askId) =>
        `The stand-in got an allow for ${askId} of Session ${sessionId} in the turn in which one deny answered two of its asks under that id.`,
    ),
  );

  return [...notReached, ...unsent, ...bothWays, ...afterDeniedTogether];
};

/* The stand-in got each prompt a Client was told was taken, once: no fewer than those, and no more
   than those and the ones whose answer was lost with the connection. */
const promptsApart = (stage: Readonly<Stage>, sessionId: string): readonly string[] => {
  const sent = stage.answered.filter(
    (answered) => answered.method === "sendPrompt" && answered.sessionId === sessionId,
  );

  const taken = sent.filter(({ code }) => code === "ok").length;
  const unknown = sent.filter(({ code }) => code === lost).length;

  const got = processesOf(stage, sessionId)
    .flatMap(({ prompts }) => prompts)
    .filter((prompt) => isDeepStrictEqual(prompt, hello)).length;

  return got >= taken && got <= taken + unknown
    ? []
    : [
        `Session ${sessionId}: the Clients were told ${taken} prompts were taken (${unknown} answers lost), the stand-in got ${got}.`,
      ];
};

// All the checks of this file, for every Session of the run.
const oracles = (stage: Readonly<Stage>): readonly string[] => [
  ...wrongCodes(stage),
  ...stage.parts.sessionIds.flatMap((sessionId) => [
    ...textsNotHandedOver(stage, sessionId),
    ...decisionsApart(stage, sessionId),
    ...promptsApart(stage, sessionId),
  ]),
];

export { oracles };
