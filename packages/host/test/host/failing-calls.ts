import type { Call, HowItFails } from "#test/stand-ins/failures.ts";
import type { HostRun, InASession, SessionOptions } from "./with-host.ts";
import { codeOf, valueOf, viewWhen, within } from "./steps.ts";
import { failuresOf, hello, showing } from "./views.ts";
import { withSession, withTurn } from "./with-host.ts";
import type { Result } from "@dm-bench/contract";

/* Scenes in which one call of the Host to a Harness fails, in a way the stand-in is told, and what
   a run of one shows, for the tests that compare one way of failing with another. */

// How long a test waits for an answer, well within the time limit of a test.
const answerLimit = 1500;

const noCloses = 0;

/* What a Client and the stand-in saw of one way of failing, without the failure's words: the
   failure items are counted, and so are the calls of close the Harness got, taken or not. */
interface Seen {
  readonly answers: readonly string[];
  readonly closes: number;
  readonly failures: number;
  readonly state: string;
}

// The code of the answer to a request, or "late" when it did not come.
const codeWithin = async (request: Readonly<Promise<Result<unknown, string>>>): Promise<string> => {
  const answer = await within(answerLimit, request, "late" as const);

  return answer === "late" ? answer : codeOf(answer);
};

// What the Client sees of the Session once everything has come, and how often the Harness closed.
const seenAfter = async (
  { client, sessionId, standIn }: InASession,
  answers: readonly string[],
): Promise<Seen> => {
  await client.settle();

  const view = valueOf(client.view(sessionId));

  await client.close();

  return {
    answers,
    closes: standIn.processes.reduce((closes, process) => closes + process.closes, noCloses),
    failures: failuresOf(view).length,
    state: view.state,
  };
};

// The Client prompts twice; the call fails at the first prompt.
const prompting =
  (call: Call) =>
  async (session: InASession, how: HowItFails): Promise<Seen> => {
    const { client, sessionId, standIn } = session;

    standIn.failNext(call, how);

    const sent = await codeWithin(client.request("sendPrompt", { prompt: hello, sessionId }));

    await client.settle();

    const next = await codeWithin(client.request("sendPrompt", { prompt: hello, sessionId }));

    return seenAfter(session, [sent, next]);
  };

// The Harness asks for a permission, and the next answer the Host hands it fails.
const askedThenFailing = async (
  { client, sessionId, standIn }: InASession,
  how: HowItFails,
): Promise<void> => {
  standIn.last(sessionId).ask("Write");
  await viewWhen(client, sessionId, showing("waitingForAnswer"));
  standIn.failNext("answer", how);
};

// The Client's answer to a permission request fails.
const answerFailing = async (session: InASession, how: HowItFails): Promise<Seen> => {
  const { client, sessionId } = session;

  await askedThenFailing(session, how);

  const answer = { answer: { decision: "allow" }, requestId: "request-1", sessionId } as const;
  const answered = await codeWithin(client.request("answerPermission", answer));
  const again = await codeWithin(client.request("answerPermission", answer));

  return seenAfter(session, [answered, again]);
};

// The Harness asks for a permission, and the deny that the Client's stop makes the Host give fails.
const denyFailing = async (session: InASession, how: HowItFails): Promise<Seen> => {
  const { client, sessionId } = session;

  await askedThenFailing(session, how);

  const stopped = await codeWithin(client.request("stopTurn", { sessionId }));

  return seenAfter(session, [stopped]);
};

// The interrupt is not confirmed, and the close that a second stopTurn asks for fails.
const closeFailing = async (session: InASession, how: HowItFails): Promise<Seen> => {
  const { client, sessionId, standIn } = session;

  const first = await codeWithin(client.request("stopTurn", { sessionId }));

  standIn.failNext("close", how);

  const second = await codeWithin(client.request("stopTurn", { sessionId }));

  return seenAfter(session, [first, second]);
};

// The interrupt of the Client's stopTurn fails.
const interruptFailing = async (session: InASession, how: HowItFails): Promise<Seen> => {
  const { client, sessionId, standIn } = session;

  standIn.failNext("interrupt", how);

  const stopped = await codeWithin(client.request("stopTurn", { sessionId }));

  return seenAfter(session, [stopped]);
};

// A process that does nothing when interrupted, so that a second stopTurn asks for its close.
const deaf = { behaviour: { onClose: "end", onInterrupt: "nothing" } } as const;

// How a call fails in a Session, and whether a turn runs first.
interface Scene {
  readonly act: (session: InASession, how: HowItFails) => Promise<Seen>;
  readonly inATurn: boolean;
  readonly options?: SessionOptions;
}

const scenes = {
  "answer to a deny at a stop": { act: denyFailing, inATurn: true },
  "answer to a permission request": { act: answerFailing, inATurn: true },
  "close at a second stopTurn": { act: closeFailing, inATurn: true, options: deaf },
  happenings: { act: prompting("happenings"), inATurn: false },
  interrupt: { act: interruptFailing, inATurn: true },
  iterate: { act: prompting("iterate"), inATurn: false },
  open: { act: prompting("open"), inATurn: false },
  send: { act: prompting("send"), inATurn: false },
} satisfies Record<string, Scene>;

const runScene = async (
  { act, inATurn, options }: Scene,
  how: HowItFails,
): Promise<HostRun<Seen>> => {
  const inASession = inATurn ? withTurn : withSession;

  const run = await inASession(async (session) => {
    const seen = await act(session, how);

    return seen;
  }, options);

  return run;
};

// What a run shows: what the Client saw, the failure report, and the report of the Host's stop.
interface Shown {
  readonly ended: number;
  readonly notConfirmed: number;
  readonly reported: readonly string[];
  readonly seen: Seen;
}

// How many Sessions the report of the Host's stop names in each part.
const shown = ({ reported, seen, stopped }: HostRun<Seen>): Shown => ({
  ended: stopped.sessions.ended.length,
  notConfirmed: stopped.sessions.notConfirmed.length,
  reported,
  seen,
});

export { answerLimit, runScene, scenes, shown };

export type { Scene, Shown };
