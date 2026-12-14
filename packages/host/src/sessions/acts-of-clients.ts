import type { OpenProcess, Unread } from "./open-process.ts";
import type { ProcessHands, Reply, SessionActs, SessionHands, SessionPayloads } from "./hands.ts";
import type { OpenRequest } from "./requests.ts";

/* The acts of the cells for what a Client asks of a Session: attaching, a prompt, an answer to
   a permission request. docs/host-lifecycle.md says what each does. */

// A call the Harness did not take: a failure item with the reason, and the answer harnessUnavailable.
const notTaken = (
  session: SessionHands,
  reply: Reply<"answerPermission"> | Reply<"sendPrompt">,
  { message, what }: { readonly message: string; readonly what: string },
): void => {
  session.showFailure(`${what}: ${message}`);
  reply.fail("harnessUnavailable", message);
};

/* The process opened, but its output cannot be read, so the Host can never learn that it ended
   (ADR 0012): the prompt is not taken, the Harness is asked to close the process, and the
   Session holds it as a process whose close is not confirmed. */
const cannotRead = (
  session: SessionHands,
  { failure, unread }: Unread,
  reply: Reply<"sendPrompt">,
): "closeNotConfirmed" => {
  notTaken(session, reply, {
    message: failure.message,
    what: "The Harness's output could not be read",
  });

  const closed = unread.close();

  const reason = closed.ok
    ? "The Host asked the Harness to close its process, but cannot read its output, so it cannot learn whether the process ended: it may still be running."
    : `The Harness did not take the close: ${closed.failure.message}. It may still be running, and the Host cannot read its output, so it cannot learn whether the process ended.`;

  const words = `${reason} This Session cannot go on; start a new Session.`;

  session.showFailure(words);
  session.stopEnded({ ok: false, reason: words });

  return "closeNotConfirmed";
};

// Hands the prompt to the open process, and says whether a turn now runs.
const handOver = (
  session: SessionHands,
  process: Readonly<OpenProcess>,
  { prompt, reply }: SessionPayloads["prompt"],
): "running" | "stays" => {
  const sent = process.send(prompt);

  if (!sent.ok) {
    notTaken(session, reply, {
      message: sent.failure.message,
      what: "The Harness did not take the prompt",
    });

    return "stays";
  }

  session.beginTurn(prompt);
  reply.ok({});

  return "running";
};

// Hands the decision on an open request to the Harness, and says whether the turn runs again.
const passOn = (
  session: ProcessHands,
  request: OpenRequest,
  { decision, reply, requestId }: SessionPayloads["answer"],
): "running" | "stays" => {
  const passed = session.process.answer(request.askId, decision);

  if (!passed.ok) {
    notTaken(session, reply, {
      message: passed.failure.message,
      what: "The Harness did not take the answer",
    });

    return "stays";
  }

  session.requests.close(requestId);
  session.putRequest({ ...request.item, status: decision === "allow" ? "allowed" : "denied" });
  reply.ok({});

  return session.requests.anyOpen ? "stays" : "running";
};

const clientActs: Pick<
  SessionActs,
  | "forgetConnection"
  | "openProcessAndSend"
  | "passAnswer"
  | "refuseAnswer"
  | "refuseBusy"
  | "sendIntoProcess"
  | "serveSnapshot"
> = {
  forgetConnection: (session, { payload }) => {
    session.detach(payload.watcher);

    return "stays";
  },
  openProcessAndSend: (session, { payload }) => {
    const opened = session.openProcess();

    if (!opened.ok && "unread" in opened) {
      return cannotRead(session, opened, payload.reply);
    }

    if (!opened.ok) {
      notTaken(session, payload.reply, {
        message: opened.failure.message,
        what: "The Harness could not start",
      });

      return "stays";
    }

    return handOver(session, opened.value, payload) === "running" ? "running" : "ready";
  },
  passAnswer: (session, { payload }) => {
    const request = session.requests.get(payload.requestId);

    if (!request) {
      payload.reply.fail("requestNotOpen", `The request ${payload.requestId} is not open.`);

      return "stays";
    }

    return passOn(session, request, payload);
  },
  refuseAnswer: (_session, { payload: { reply, requestId } }) => {
    reply.fail(
      "requestNotOpen",
      `No request of this Session is open now, so ${requestId} is not open either.`,
    );

    return "stays";
  },
  refuseBusy: (_session, { payload: { reply } }) => {
    reply.fail("sessionBusy", "A turn runs in this Session, or a stop has not ended.");

    return "stays";
  },
  sendIntoProcess: (session, { payload }) => handOver(session, session.process, payload),
  serveSnapshot: (session, { payload: { attachId, watcher } }) => {
    session.attach(watcher, attachId);

    return "stays";
  },
};

export { clientActs };
