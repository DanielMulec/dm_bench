import type {
  AttachFailureCode,
  Event,
  Failure,
  Following,
  ProtocolFailureCode,
  Result,
  SessionView,
  Snapshot,
} from "@dm-bench/contract";
import {
  followSession,
  readAttachFailure,
  takeEvent,
  takeSnapshotPart,
  viewOf,
} from "@dm-bench/contract";
import type { Arrival } from "./inbox.ts";
import type { Heard } from "./hearing.ts";

/* What the test Client holds for each Session it attached to: the contract's own following of
   a Session, the same code the window runs, built from the snapshot and kept up to date by the
   events. */

type AttachFailure = Failure<AttachFailureCode | ProtocolFailureCode | "connectionClosed">;

type AttachResult = Result<SessionView, AttachFailure["code"]>;

const failedWith = (failure: AttachFailure): Heard<AttachResult> => ({
  heard: "value",
  value: { failure, ok: false },
});

const closedBeforeTheSnapshot = failedWith({
  code: "connectionClosed",
  message: "The connection closed before the snapshot.",
});

// A snapshot part for this attach, taken into what is assembled so far.
const takePart = (
  sessionId: string,
  assembling: Following,
  snapshot: Snapshot,
): Result<Following, "invalidMessage"> =>
  snapshot.sessionId === sessionId
    ? takeSnapshotPart(assembling, snapshot)
    : {
        failure: {
          code: "invalidMessage",
          message: `The snapshot names Session ${snapshot.sessionId}, not ${sessionId}.`,
        },
        ok: false,
      };

class Sessions {
  // The Sessions whose new snapshot has begun to arrive and is not complete yet (E5).
  readonly #betweenParts = new Set<string>();

  readonly #followed = new Map<string, Following>();

  // Reads what arrives for one attach, until the snapshot is complete or the attach failed.
  public attaching(sessionId: string): (arrival: Arrival) => Heard<AttachResult> {
    let assembling = followSession();

    const heard = (arrival: Arrival): Heard<AttachResult> => {
      if (arrival.arrived === "refusal") {
        return failedWith(arrival.refusal.failure);
      }

      if (arrival.arrived !== "message") {
        return closedBeforeTheSnapshot;
      }

      if (arrival.message.kind === "response") {
        return failedWith(readAttachFailure(arrival.message));
      }

      const step = takePart(sessionId, assembling, arrival.message);

      assembling = step.ok ? step.value : assembling;

      return step.ok && step.value.phase === "assembling"
        ? { heard: "nothing yet" }
        : this.#ended(sessionId, step);
    };

    return (arrival) => {
      const outcome = heard(arrival);

      if (outcome.heard === "nothing yet") {
        this.#betweenParts.add(sessionId);
      } else {
        this.#betweenParts.delete(sessionId);
      }

      return outcome;
    };
  }

  /* Takes an event of a followed Session, or says why it refuses it. While a new snapshot of the
     Session arrives, no event of it may come: the snapshot will replace what it changed. */
  public takeEvent(event: Event): readonly string[] {
    if (this.#betweenParts.has(event.sessionId)) {
      return [`An event of Session ${event.sessionId} came between the parts of its snapshot.`];
    }

    const following = this.#followed.get(event.sessionId);

    if (!following) {
      return [`The test Client did not attach to Session ${event.sessionId}.`];
    }

    const step = takeEvent(following, event);

    if (!step.ok) {
      return [step.failure.message];
    }

    this.#followed.set(event.sessionId, step.value);

    return [];
  }

  public view(sessionId: string): Result<SessionView, "invalidMessage"> {
    return viewOf(this.#followed.get(sessionId) ?? followSession());
  }

  // The end of an attach: the Session is followed from its complete snapshot, or the attach failed.
  #ended(sessionId: string, step: Result<Following, "invalidMessage">): Heard<AttachResult> {
    if (!step.ok) {
      return failedWith(step.failure);
    }

    this.#followed.set(sessionId, step.value);

    return { heard: "value", value: viewOf(step.value) };
  }
}

export { Sessions };

export type { AttachResult };
