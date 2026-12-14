import type { Answered, Stage } from "./stage.ts";
import type { Result, SessionView } from "@dm-bench/contract";
import type { Seeing, TestClient } from "#test/test-client/test-client.ts";
import type { Action } from "./plan.ts";
import { failedAttach } from "./checks.ts";
import { hello } from "#test/host/views.ts";
import { outcomeOf } from "#test/outcome.ts";
import { within } from "#test/host/steps.ts";

/* What a generated Client does. Its action sends and does not wait for the answer: the ledger
   waits for every answer at the end. Only a Client that settles waits, for the Host to answer
   all it sent, within a limit. */

type ClientAction = Extract<Action, { readonly client: number }>;

type SessionAction = Extract<ClientAction, { readonly session: number }>;

// A Client of the run at one of its actions, and the words the run names that action with.
interface Doing {
  readonly client: TestClient;
  readonly label: string;
  readonly stage: Readonly<Stage>;
}

// An id the Host never gave to a permission request.
const neverAsked = "never-asked";

const first = 0;

const atOnce = 0;

// The request a Client answers: the newest open one it sees, or the oldest it ever saw.
const requestIdFor = (
  view: Readonly<Result<SessionView, string>>,
  which: "newestOpen" | "oldest",
): string => {
  const requests = view.ok
    ? view.value.items.filter((item) => item.type === "permissionRequest")
    : [];

  const chosen =
    which === "newestOpen" ? requests.findLast(({ status }) => status === "open") : requests[first];

  return chosen?.requestId ?? neverAsked;
};

/* Sends a request about a Session, and keeps its answer with the state the Client saw when it
   came, and the words of a failed answer: they may be where a failure was reported. */
const send = (
  { client, label, stage }: Doing,
  sent: Omit<Answered, "code" | "state" | "stopCalled">,
  request: (on: TestClient) => Promise<Seeing<Answered["method"]>>,
): void => {
  stage.ledger.track(label, request(client), ({ result, state }) => {
    // The run's requests are valid, so an invalidMessage says that the Host's answer was not.
    if (!result.ok && result.failure.code === "invalidMessage") {
      stage.ledger.problem(
        `${label}: the Host's answer could not be read: ${result.failure.message}`,
      );
    } else if (!result.ok) {
      stage.keepFailure(result.failure.message);
    }

    const code = result.ok ? "ok" : result.failure.code;

    stage.answer({ ...sent, code, state, stopCalled: stage.stopCalled });
  });
};

const answer = (doing: Doing, action: Extract<SessionAction, { readonly act: "answer" }>): void => {
  const sessionId = doing.stage.sessionId(action.session);
  const requestId = requestIdFor(doing.client.view(sessionId), action.which);
  const { decision } = action;
  const sent = { decision, method: "answerPermission", requestId, sessionId } as const;

  send(doing, sent, async (on) => {
    const answered = await on.requestSeeing(
      "answerPermission",
      { answer: { decision }, requestId, sessionId },
      sessionId,
    );

    return answered;
  });
};

// An attach that failed where it may not is a finding: no later check sees a view it never got.
const attach = ({ client, label, stage }: Doing, sessionId: string): void => {
  stage.ledger.track(label, client.attach(sessionId), (result) => {
    if (result.ok) {
      stage.slots.markAttached(client, sessionId);
    } else if (failedAttach({ code: result.failure.code, stopCalled: stage.stopCalled })) {
      stage.ledger.problem(`${label}: the attach failed: ${JSON.stringify(result.failure)}`);
    }
  });
};

const askAboutSession = (doing: Doing, action: SessionAction): void => {
  const sessionId = doing.stage.sessionId(action.session);

  if (action.act === "answer") {
    answer(doing, action);
  } else if (action.act === "attach") {
    attach(doing, sessionId);
  } else {
    const method = action.act === "prompt" ? "sendPrompt" : "stopTurn";

    send(doing, { method, sessionId }, async (on) => {
      const sent = await (method === "sendPrompt"
        ? on.requestSeeing("sendPrompt", { prompt: hello, sessionId }, sessionId)
        : on.requestSeeing("stopTurn", { sessionId }, sessionId));

      return sent;
    });
  }
};

/* Sends a frame that is not a message. The Host answers it with a refusal, or the connection
   closes first, as when the Host stops; the test Client fails the call then, which is no
   failure of the Host. */
const sendInvalidFrame = async (client: TestClient): Promise<void> => {
  const answered = await outcomeOf(client.sendText("not json"));
  const closed = await within(atOnce, client.closed(), "open");

  if (!answered.ok && closed === "open") {
    throw answered.error;
  }
};

// Waits until the Host answered all this Client sent, within a limit.
const settle = async ({ client, label, stage }: Doing): Promise<void> => {
  const settling = client.settle();

  stage.ledger.track(label, settling);
  await stage.wait(outcomeOf(settling), label);
};

const actWithClient = async (doing: Doing, action: ClientAction): Promise<void> => {
  if ("session" in action) {
    askAboutSession(doing, action);
  } else if (action.act === "invalidFrame") {
    doing.stage.ledger.track(doing.label, sendInvalidFrame(doing.client));
  } else if (action.act === "leave") {
    doing.stage.slots.leave(action.client);
    doing.stage.ledger.track(
      doing.label,
      action.how === "close" ? doing.client.close() : doing.client.leave(),
    );
  } else {
    await settle(doing);
  }
};

const actAsClient = async (
  stage: Readonly<Stage>,
  action: ClientAction,
  label: string,
): Promise<void> => {
  if (action.act === "connect") {
    stage.slots.connect(action.client, label);

    return;
  }

  const client = await stage.slots.clientOf(action.client);

  if (client !== "none") {
    await actWithClient({ client, label, stage }, action);
  }
};

export { actAsClient };
