import type { JsonValue, SessionView } from "@dm-bench/contract";
import { hello, showing } from "./views.ts";
import { valueOf, viewWhen } from "./steps.ts";
import type { InASession } from "./with-host.ts";
import type { RequestResult } from "#test/test-client/test-client.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import type { StopReport } from "@dm-bench/host";

/* Steps many tests of a Session take: the Harness ends the turn or asks for a permission, a
   Client stops the turn or sends a prompt twice. Each waits until the Client sees its outcome. */

// The Harness ends the turn, and the Client sees the Session ready.
const turnEnded = async ({ client, sessionId, standIn }: InASession): Promise<SessionView> => {
  standIn.last(sessionId).endTurn();

  const view = await viewWhen(client, sessionId, showing("ready"));

  return view;
};

// The Harness asks for a permission, and the Client sees the Session wait; gives the ask's id.
const askedFor = async (
  { client, sessionId, standIn }: InASession,
  input: JsonValue = {},
): Promise<string> => {
  const askId = standIn.last(sessionId).ask("Write", input);

  await viewWhen(client, sessionId, showing("waitingForAnswer"));

  return askId;
};

// The Client stops the turn and sees the Session stopping; gives the stop's answer to come.
const stopping = async ({
  client,
  sessionId,
}: InASession): Promise<{ readonly answer: Promise<RequestResult<"stopTurn">> }> => {
  const answer = client.request("stopTurn", { sessionId });

  await viewWhen(client, sessionId, showing("stopping"));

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
  const view = await viewWhen(client, sessionId, showing("stopNotConfirmed"));

  return { stopped, view };
};

/* A turn runs and ends, and then the Harness sends a piece of text, which the Host drops and
   reports, for no turn runs. */
const strayPiece = async ({
  client,
  sessionId,
  standIn,
}: Pick<InASession, "client" | "sessionId" | "standIn">): Promise<void> => {
  await client.request("sendPrompt", { prompt: hello, sessionId });
  standIn.last(sessionId).endTurn();
  await viewWhen(client, sessionId, showing("ready"));
  standIn.last(sessionId).piece("stray");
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

// The last process of a test's Session, which the test looks at after the Host's stop.
interface LastProcess {
  readonly process: Readonly<StandInProcess>;
  readonly sessionId: string;
}

// The Client leaves, and the test keeps the Session's last process for after the Host's stop.
const leftWithProcess = async ({
  client,
  sessionId,
  standIn,
}: InASession): Promise<LastProcess> => {
  await client.close();

  return { process: standIn.last(sessionId), sessionId };
};

/* How often the Harness was asked to close the process by the end of the Host's stop, and the
   Sessions the stop's report names as not confirmed ended. */
interface ClosesAndNamed {
  readonly closes: number;
  readonly named: readonly string[];
}

const closesAndNamed = ({
  seen,
  stopped,
}: {
  readonly seen: LastProcess;
  readonly stopped: StopReport;
}): ClosesAndNamed => ({
  closes: seen.process.closes,
  named: stopped.sessions.notConfirmed.map(({ sessionId }) => sessionId),
});

export {
  askedFor,
  closesAndNamed,
  leftWithProcess,
  notConfirmed,
  promptTwice,
  stopping,
  strayPiece,
  turnEnded,
};
