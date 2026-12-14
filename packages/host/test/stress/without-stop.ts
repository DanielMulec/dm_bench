import type { Result, SessionState, SessionView } from "@dm-bench/contract";
import { cannotGoOnProblem, findings, outputUnread } from "./findings.ts";
import type { Named } from "./slots.ts";
import type { Stage } from "./stage.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { hostLimits } from "./opening.ts";
import { isDeepStrictEqual } from "node:util";
import { outcomeOf } from "#test/outcome.ts";
import { within } from "#test/host/steps.ts";

/* The end of a run of the first property, which has no stop of the Host: the stand-in works
   again, and a fresh Client frees every Session, with a stop and a second stop where the first
   was not confirmed, and runs a complete turn in each. Then a Client that attaches at the end
   sees what the observer sees. */

// A margin for a loaded Mac, in ms.
const margin = 500;

// How long the end waits for one answer: a stop of a turn and a close, each to its limit, and a margin.
const answerLimit = hostLimits.turnStop + hostLimits.process + margin;

// A stop, a second stop, and a wait for each, and once more.
const roundsToFree = 4;

const lastText = "the last turn";

// The prompt of the last turn, which no action of the run sends, so that the Harness's getting it shows.
const lastPrompt = [{ text: "The last prompt", type: "text" }] as const;

const none = 0;

const oneRound = 1;

const last = -1;

const turnDone = (view: SessionView): boolean =>
  view.state === "ready" &&
  view.items.some((item) => item.type === "text" && item.text === lastText && item.complete);

// Waits for the work within the end's limit; gives "late" when it did not come.
const waitAtEnd = async <Value>(work: Readonly<Promise<Value>>): Promise<Value | "late"> => {
  const outcome = await within(answerLimit, outcomeOf(work), "late" as const);

  return outcome === "late" || !outcome.ok ? "late" : outcome.value;
};

const stateOf = (client: TestClient, sessionId: string): SessionState | "unknown" => {
  const view = client.view(sessionId);

  return view.ok ? view.value.state : "unknown";
};

// Stops the turn, or waits for the stop under way to end, until the Session is ready.
const free = async (client: TestClient, sessionId: string, rounds: number): Promise<void> => {
  const state = stateOf(client, sessionId);

  if (state === "ready" || rounds === none) {
    return;
  }

  await (state === "stopping" || state === "closing"
    ? waitAtEnd(client.waitForView(sessionId, (view) => view.state !== state))
    : waitAtEnd(client.request("stopTurn", { sessionId })));
  await free(client, sessionId, rounds - oneRound);
};

// The Harness answers the last prompt and ends the turn; gives what went wrong.
const lastTurn = async (
  client: TestClient,
  sessionId: string,
  process: Readonly<StandInProcess>,
): Promise<string> => {
  if (!isDeepStrictEqual(process.prompts.at(last), lastPrompt)) {
    return `The Harness never got the last prompt of Session ${sessionId}: ${JSON.stringify(process.prompts)}`;
  }

  process.piece(lastText);
  process.endTurn();

  const done = await waitAtEnd(client.waitForView(sessionId, turnDone));

  return done === "late"
    ? `Session ${sessionId} did not end its last turn: ${JSON.stringify(client.view(sessionId))}`
    : "";
};

// Frees one Session and runs a complete turn in it; gives what went wrong.
const turnIn = async (
  stage: Readonly<Stage>,
  client: TestClient,
  sessionId: string,
): Promise<string> => {
  // A close that a stop of the run began is let end first: it ends at the process limit.
  if (outputUnread(stage, sessionId)) {
    const view = await waitAtEnd(
      client.waitForView(sessionId, (shown) => shown.state !== "closing"),
    );

    return cannotGoOnProblem(sessionId, view);
  }

  await free(client, sessionId, roundsToFree);

  const prompted = await waitAtEnd(client.request("sendPrompt", { prompt: lastPrompt, sessionId }));
  const process = stage.processOf(sessionId);

  if (prompted === "late" || !prompted.ok || process === "none") {
    return `Session ${sessionId} took no prompt at the end: ${JSON.stringify(prompted)}, state ${stateOf(client, sessionId)}.`;
  }

  const problem = await lastTurn(client, sessionId, process);

  return problem;
};

const notAttached = (message: string): Result<never, "notAttached"> => ({
  failure: { code: "notAttached", message },
  ok: false,
});

// A new Client attached to every Session, held by the stage, or what went wrong.
const freshClient = async (
  stage: Readonly<Stage>,
  name: string,
): Promise<Result<Named, "notAttached">> => {
  const client = await waitAtEnd(connectTestClient(stage.parts.host.url));

  if (client === "late") {
    return notAttached(`${name} could not connect.`);
  }

  const named = { client, name, sessions: new Set(stage.parts.sessionIds) };

  stage.adopt(named);

  const attached = await Promise.all(
    stage.parts.sessionIds.map(async (sessionId) => {
      const result = await waitAtEnd(client.attach(sessionId));

      return result;
    }),
  );

  return attached.every((result) => result !== "late" && result.ok)
    ? { ok: true, value: named }
    : notAttached(`${name} could not attach to every Session: ${JSON.stringify(attached)}`);
};

// The stand-in works again, and the end waits for every answer the sequence did not wait for.
const failuresOff = async (stage: Readonly<Stage>): Promise<void> => {
  stage.parts.standIn.failAsPlanned(false);
  stage.parts.standIn.behave({ onClose: "end", onInterrupt: "endTurn" });
  stage.releaseInterrupts();
  await stage.ledger.settled(answerLimit);
};

// Every Session freed and a complete turn run in it, by one Client; gives what went wrong.
const turnsIn = async (stage: Readonly<Stage>, { client }: Named): Promise<readonly string[]> => {
  const turns = await Promise.all(
    stage.parts.sessionIds.map(async (sessionId) => {
      const problem = await turnIn(stage, client, sessionId);

      return problem;
    }),
  );

  return turns.filter((problem) => problem !== "");
};

const endWithoutStop = async (stage: Readonly<Stage>): Promise<readonly string[]> => {
  await failuresOff(stage);

  const fresh = await freshClient(stage, "the fresh Client");

  if (!fresh.ok) {
    return [fresh.failure.message];
  }

  const turns = await turnsIn(stage, fresh.value);
  const late = await freshClient(stage, "the late Client");
  const clients = await stage.clients();

  await Promise.all(
    clients.map(async ({ client }) => {
      await waitAtEnd(client.settle());
    }),
  );

  return [...turns, ...(late.ok ? [] : [late.failure.message]), ...findings(stage, clients, [])];
};

export { endWithoutStop };
