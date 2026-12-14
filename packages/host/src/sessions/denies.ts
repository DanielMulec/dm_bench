import type { ProcessHands } from "./hands.ts";

/* Denies the Host gives a Harness on its own: to a permission request that came when it could
   not be asked, and to every open request that a stop withdraws. A deny the Harness does not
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

export { deny, withdrawAndDeny };
