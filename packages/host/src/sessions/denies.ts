import type { ProcessHands } from "./hands.ts";

/* Denies the Host gives a Harness on its own: to a permission request that came when it could
   not be asked, to every open request that a stop withdraws, and to an ask with the id of a
   request that is still open. A deny the Harness does not
   take is shown as a failure item. */

const deny = (session: ProcessHands, askId: string): void => {
  const denied = session.process.answer(askId, "deny");

  if (!denied.ok) {
    session.showFailure(`The Harness did not take a deny: ${denied.failure.message}`);
  }
};

// Withdraws every open request of the turn, and denies each to the Harness.
const withdrawAndDeny = (session: ProcessHands): void => {
  for (const { askId } of session.withdrawAll()) {
    deny(session, askId);
  }
};

/* Denies an ask, and with it the request that is still open under its id, if there is one: then
   the Harness asked twice with one id, and the Host fails closed, so that no allow can follow the
   deny it gave for that id. The Session is running again when no request is left open. The caller
   may hand in the open request it already looked up. Growth: one look through the open requests
   of the turn, for each ask in waitingForAnswer. */
const denyWithItsOpenRequest = (
  session: ProcessHands,
  askId: string,
  open = session.requests.findAsked(askId),
): "running" | "stays" => {
  deny(session, askId);

  if (open) {
    session.requests.close(open.item.requestId);
    session.putRequest({ ...open.item, status: "denied" });
    session.showFailure(
      `The Harness asked twice with the id ${askId} while its first request was open; the Host denied both.`,
    );
  }

  return session.requests.anyOpen ? "stays" : "running";
};

export { deny, denyWithItsOpenRequest, withdrawAndDeny };
