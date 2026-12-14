import type { JsonValue, SessionView } from "@dm-bench/contract";
import { valueOf, viewWhen } from "./steps.ts";
import type { InASession } from "./with-host.ts";
import type { RequestResult } from "#test/test-client/test-client.ts";
import { hello } from "./views.ts";

/* Steps many tests of a Session take: the Harness ends the turn or asks for a permission, a
   Client stops the turn or sends a prompt twice. Each waits until the Client sees its outcome. */

const isReady = (view: SessionView): boolean => view.state === "ready";

const isWaiting = (view: SessionView): boolean => view.state === "waitingForAnswer";

const isStopping = (view: SessionView): boolean => view.state === "stopping";

const isNotConfirmed = (view: SessionView): boolean => view.state === "stopNotConfirmed";

// The Harness ends the turn, and the Client sees the Session ready.
const turnEnded = async ({ client, sessionId, standIn }: InASession): Promise<SessionView> => {
  standIn.last(sessionId).endTurn();

  const view = await viewWhen(client, sessionId, isReady);

  return view;
};

// The Harness asks for a permission, and the Client sees the Session wait; gives the ask's id.
const askedFor = async (
  { client, sessionId, standIn }: InASession,
  input: JsonValue = {},
): Promise<string> => {
  const askId = standIn.last(sessionId).ask("Write", input);

  await viewWhen(client, sessionId, isWaiting);

  return askId;
};

// The Client stops the turn and sees the Session stopping; gives the stop's answer to come.
const stopping = async ({
  client,
  sessionId,
}: InASession): Promise<{ readonly answer: Promise<RequestResult<"stopTurn">> }> => {
  const answer = client.request("stopTurn", { sessionId });

  await viewWhen(client, sessionId, isStopping);

  return { answer };
};

// The Client stops the turn and the stop is not confirmed; gives the answer and the view.
const notConfirmed = async ({
  client,
  sessionId,
}: InASession): Promise<{
  readonly stopped: RequestResult<"stopTurn">;
  readonly view: SessionView;
}> => {
  const stopped = await client.request("stopTurn", { sessionId });
  const view = await viewWhen(client, sessionId, isNotConfirmed);

  return { stopped, view };
};

// The Client sends a prompt, looks at the Session once all has come, and sends a prompt again.
const promptTwice = async ({
  client,
  sessionId,
}: InASession): Promise<{
  readonly next: RequestResult<"sendPrompt">;
  readonly sent: RequestResult<"sendPrompt">;
  readonly view: SessionView;
}> => {
  const sent = await client.request("sendPrompt", { prompt: hello, sessionId });

  await client.settle();

  const view = valueOf(client.view(sessionId));
  const next = await client.request("sendPrompt", { prompt: hello, sessionId });

  await client.close();

  return { next, sent, view };
};

export { askedFor, notConfirmed, promptTwice, stopping, turnEnded };
