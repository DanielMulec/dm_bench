import type { SessionActs, SessionHands } from "./hands.ts";
import { withdrawAndDeny } from "./denies.ts";

/* The acts of the cells for stopping: a stop a Client asks for, the Host's stop, their time
   limits, and an interrupt that fails. docs/host-lifecycle.md says what each does. */

const second = 1000;

const seconds = (ms: number): string => `${ms / second} s`;

// A stop that is not confirmed: a failure item with the reason, and the waiting stops answered.
const notConfirmed = (session: SessionHands, reason: string): void => {
  session.showFailure(reason);
  session.stopEnded({ ok: false, reason });
};

// The interrupt of a stop that is over failed: the Session is told, and nothing else changes.
const lateInterruptFailure: SessionActs["lateInterruptFailure"] = (session, { payload }) => {
  session.showFailure(`The interrupt of an earlier stop failed: ${payload.reason}`);

  return "stays";
};

const stopActs: Pick<
  SessionActs,
  | "alreadyEnded"
  | "closeLimitPassed"
  | "closeTheProcess"
  | "interruptLimitPassed"
  | "interruptRefused"
  | "interruptTheTurn"
  | "joinTheStop"
  | "keepClosing"
  | "lateInterruptFailure"
  | "nothingToStop"
  | "staleLimit"
> = {
  alreadyEnded: () => "stays",
  closeLimitPassed: (session, { payload }) => {
    // Guards against a timer that Node had already queued when a later stop cancelled it.
    if (payload.stop !== session.currentStop()) {
      return "stays";
    }

    const reason = `The Harness did not confirm within ${seconds(session.limits.process)} that its process ended. It may still be running.`;

    notConfirmed(session, reason);

    return "closeNotConfirmed";
  },
  closeTheProcess: (session, occurrence) => {
    withdrawAndDeny(session);

    if (occurrence.event === "stopTurn") {
      session.waitForStop(occurrence.payload.reply);
    }

    session.startStop("process");

    const closed = session.process.close();

    if (closed.ok) {
      return "closing";
    }

    const reason = `The Harness did not take the close: ${closed.failure.message}`;

    notConfirmed(session, reason);

    return "closeNotConfirmed";
  },
  interruptLimitPassed: (session, { payload }) => {
    // Guards against a timer that Node had already queued when a later stop cancelled it.
    if (payload.stop !== session.currentStop()) {
      return "stays";
    }

    const reason = `The Harness did not confirm the stop within ${seconds(session.limits.turnStop)}. It may still be working; a second stop asks the Harness to close its process.`;

    notConfirmed(session, reason);

    return "interruptNotConfirmed";
  },
  interruptRefused: (session, occurrence) => {
    if (occurrence.payload.stop !== session.currentStop()) {
      return lateInterruptFailure(session, occurrence);
    }

    const reason = `The Harness did not take the stop: ${occurrence.payload.reason}`;

    notConfirmed(session, reason);

    return "interruptNotConfirmed";
  },
  interruptTheTurn: (session, { payload }) => {
    withdrawAndDeny(session);
    session.waitForStop(payload.reply);
    session.process.interrupt(session.startStop("turnStop"));

    return "stopping";
  },
  joinTheStop: (session, { payload }) => {
    session.waitForStop(payload.reply);

    return "stays";
  },
  keepClosing: () => "stays",
  lateInterruptFailure,
  nothingToStop: (_session, { payload }) => {
    payload.reply.ok({});

    return "stays";
  },
  staleLimit: () => "stays",
};

export { stopActs };
