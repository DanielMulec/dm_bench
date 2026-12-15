import type { HappeningOf, SessionActs, SessionHands } from "./hands.ts";
import { deny, denyAskedAgain, denyWithItsOpenRequest } from "./denies.ts";

/* The acts of the cells for what the Harness reports: pieces of text, permission requests, the
   end of a turn, a report the Host could not read, and the end of its process.
   docs/host-lifecycle.md says what each does. */

// A piece of text that came when no turn ran is dropped, and reported.
const dropPiece: SessionActs["dropPiece"] = (session) => {
  session.report("The Harness sent a piece of text when no turn ran; it was dropped.");

  return "stays";
};

// A turn's end with a failure puts the failure into the conversation.
const showIfFailed = (session: SessionHands, ended: HappeningOf<"turnEnded">): void => {
  if ("failure" in ended) {
    session.showFailure(ended.failure);
  }
};

const harnessActs: Pick<
  SessionActs,
  | "appendText"
  | "appendTextIfTurnRuns"
  | "confirmClose"
  | "confirmInterrupt"
  | "dropPiece"
  | "endTurn"
  | "ignoreWithdrawal"
  | "openRequest"
  | "openRequestUnlessAsked"
  | "outputAfterEnd"
  | "processEndedUnasked"
  | "refuseLateAsk"
  | "refuseUnreadable"
  | "refuseUnreadableWhileWaiting"
  | "turnEndOutsideTurn"
  | "turnEndWhileClosing"
  | "withdrawRequest"
> = {
  appendText: (session, { payload }) => {
    session.appendText(payload.text);

    return "stays";
  },
  appendTextIfTurnRuns: (session, occurrence) => {
    if (!session.turnRuns()) {
      return dropPiece(session, occurrence);
    }

    session.appendText(occurrence.payload.text);

    return "stays";
  },
  confirmClose: (session, { payload }) => {
    session.endTurn();

    if ("error" in payload) {
      session.showFailure(`The Harness's process ended: ${payload.error}`);
    }

    session.stopEnded({ ok: true });

    return "noProcess";
  },
  confirmInterrupt: (session, { payload }) => {
    session.endTurn();
    showIfFailed(session, payload);
    session.stopEnded({ ok: true });

    return "ready";
  },
  dropPiece,
  endTurn: (session, { payload }) => {
    session.withdrawAll();
    session.endTurn();
    showIfFailed(session, payload);

    return "ready";
  },
  ignoreWithdrawal: () => "stays",
  openRequest: (session, { payload }) => {
    if (session.requests.deniedAsAskedTwice(payload.askId)) {
      denyAskedAgain(session, payload.askId);

      return "stays";
    }

    session.openRequest(payload);

    return "waitingForAnswer";
  },
  openRequestUnlessAsked: (session, { payload }) => {
    if (session.requests.deniedAsAskedTwice(payload.askId)) {
      denyAskedAgain(session, payload.askId);

      return "stays";
    }

    const open = session.requests.findAsked(payload.askId);

    if (open) {
      return denyWithItsOpenRequest(session, payload.askId, open);
    }

    session.openRequest(payload);

    return "stays";
  },
  outputAfterEnd: (session, { event }) => {
    session.report(`The Harness reported ${event} after its process had ended.`);

    return "stays";
  },
  processEndedUnasked: (session, { payload }) => {
    session.withdrawAll();
    session.endTurn();
    session.showFailure(
      "error" in payload
        ? `The Harness's process ended: ${payload.error}`
        : "The Harness's process ended.",
    );
    session.stopEnded({ ok: true });

    return "noProcess";
  },
  refuseLateAsk: (session, { payload }) => {
    deny(session, payload.askId);

    return "stays";
  },
  refuseUnreadable: (session, { payload }) => {
    session.showAndReport(payload.words);

    if ("askId" in payload) {
      deny(session, payload.askId);
    }

    return "stays";
  },
  refuseUnreadableWhileWaiting: (session, { payload }) => {
    session.showAndReport(payload.words);

    return "askId" in payload ? denyWithItsOpenRequest(session, payload.askId) : "stays";
  },
  turnEndOutsideTurn: (session, { payload }) => {
    showIfFailed(session, payload);

    return "stays";
  },
  turnEndWhileClosing: (session, { payload }) => {
    session.endTurn();
    showIfFailed(session, payload);

    return "stays";
  },
  withdrawRequest: (session, { payload }) => {
    const request = session.requests.findAsked(payload.askId);

    if (!request) {
      return "stays";
    }

    session.requests.close(request.item.requestId);
    session.putRequest({ ...request.item, status: "withdrawn" });

    return session.requests.anyOpen ? "stays" : "running";
  },
};

export { harnessActs };
