import type { Refusal, Response } from "@dm-bench/contract";
import { readHostMessage } from "@dm-bench/contract";

/* Where the test Client's messages from the Host arrive, and the calls that wait for them. Every
   message is read with the Client's reader from the contract and handed to the one call that
   owns it by its id. A message that no call owns, or that the reader refuses without a readable
   id of an open call, breaks the test Client, so that no test can pass over it. */

// What a waiting call gets: the message for it, its refusal, or the end of the connection.
type Arrival =
  | { readonly arrived: "message"; readonly message: Response }
  | { readonly arrived: "refusal"; readonly refusal: Refusal }
  | { readonly arrived: "closed" };

// A refused message that no call owned, with the reason, for the test to read or to fail on.
interface OwnerlessRefusal {
  readonly reason: string;
  readonly text: string;
}

interface Inbox {
  readonly close: () => void;
  readonly deliver: (text: string) => void;
  readonly failOnUntakenRefusals: () => void;
  readonly takeRefusals: () => readonly OwnerlessRefusal[];
  readonly wait: (owner: string) => Promise<Arrival>;
}

// The owner of a response without an id: a frame sent as text whose id could not be read.
const noOwner = "";

const describeRefusals = (refusals: readonly OwnerlessRefusal[]): string =>
  [
    "The test Client refused a message from the Host that no call waited for:",
    ...refusals.map(({ reason, text }) => `${reason}\n  ${text}`),
  ].join("\n");

/* Where a message from the Host goes: to the call that owns it, if one waits, or to no call.
   `refused` is what the test Client reports when no call takes it. */
type Route =
  | {
      readonly arrival: Arrival;
      readonly owner: string;
      readonly refused: OwnerlessRefusal;
      readonly to: "owner";
    }
  | { readonly refused: OwnerlessRefusal; readonly to: "nobody" };

const nothingYet = 0;

const routeOf = (text: string): Route => {
  const reading = readHostMessage(text);

  if (reading.ok) {
    const owner = reading.value.id ?? noOwner;

    return {
      arrival: { arrived: "message", message: reading.value },
      owner,
      refused: { reason: `No call waits for a response with the id "${owner}".`, text },
      to: "owner",
    };
  }

  const owner = reading.refusal.id ?? noOwner;
  const refused = { reason: reading.refusal.failure.message, text };

  return owner === noOwner
    ? { refused, to: "nobody" }
    : { arrival: { arrived: "refusal", refusal: reading.refusal }, owner, refused, to: "owner" };
};

const createInbox = (): Inbox => {
  const waiting = new Map<string, PromiseWithResolvers<Arrival>>();
  const ownerless: OwnerlessRefusal[] = [];
  let connectionOpen = true;

  const endEveryWait = (arrival: Arrival): void => {
    for (const waiter of waiting.values()) {
      if (ownerless.length > nothingYet) {
        waiter.reject(new Error(describeRefusals(ownerless)));
      } else {
        waiter.resolve(arrival);
      }
    }

    waiting.clear();
  };

  const deliver = (text: string): void => {
    const route = routeOf(text);

    if (route.to === "owner" && waiting.has(route.owner)) {
      waiting.get(route.owner)?.resolve(route.arrival);
      waiting.delete(route.owner);

      return;
    }

    ownerless.push(route.refused);
    endEveryWait({ arrived: "closed" });
  };

  const failOnUntakenRefusals = (): void => {
    if (ownerless.length > nothingYet) {
      throw new Error(describeRefusals(ownerless));
    }
  };

  const wait = async (owner: string): Promise<Arrival> => {
    failOnUntakenRefusals();

    if (!connectionOpen) {
      return { arrived: "closed" };
    }

    const waiter = Promise.withResolvers<Arrival>();

    waiting.set(owner, waiter);

    const arrival = await waiter.promise;

    return arrival;
  };

  return {
    close: (): void => {
      connectionOpen = false;
      endEveryWait({ arrived: "closed" });
    },
    deliver,
    failOnUntakenRefusals,
    takeRefusals: (): readonly OwnerlessRefusal[] => ownerless.splice(nothingYet),
    wait,
  };
};

export { createInbox, noOwner };

export type { Arrival, OwnerlessRefusal };
