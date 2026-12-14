import type { Event, Refusal, Response, Snapshot } from "@dm-bench/contract";
import { readHostMessage } from "@dm-bench/contract";

/* Where the test Client's messages from the Host arrive, and the calls that wait for them. Every
   message is read with the Client's reader from the contract. A response or a snapshot part goes
   to the one call that owns its id; an event goes to the Session it names. A message that no
   call owns, an event the Session refuses, or a refused message without the readable id of an
   open call breaks the test Client, so that no test can pass over it. */

/* What a waiting call is told: a message for it, its refusal, that an event was taken, the end
   of the connection, or that the test Client broke on a message that no call owned. */
type Arrival =
  | { readonly arrived: "message"; readonly message: Response | Snapshot }
  | { readonly arrived: "refusal"; readonly refusal: Refusal }
  | { readonly arrived: "event" }
  | { readonly arrived: "closed" }
  | { readonly arrived: "broken"; readonly description: string };

// A waiting call takes what arrives and says whether it waits for more.
type Listener = (arrival: Arrival) => "done" | "more";

// A refused message that no call owned, with the reason, for the test to read or to fail on.
interface OwnerlessRefusal {
  readonly reason: string;
  readonly text: string;
}

// The Sessions the test Client follows take each event, or say why they refuse it.
type EventTaker = (event: Event) => readonly string[];

// The owner of a response without an id: a frame sent as text whose id could not be read.
const noOwner = "";

const nothingYet = 0;

const describeRefusals = (refusals: readonly OwnerlessRefusal[]): string =>
  [
    "The test Client refused a message from the Host that no call waited for:",
    ...refusals.map(({ reason, text }) => `${reason}\n  ${text}`),
  ].join("\n");

class Inbox {
  readonly #eventListeners = new Set<Listener>();

  readonly #ownerless: OwnerlessRefusal[] = [];

  // The calls that wait under each owner, oldest first: a refusal without an id goes to the oldest (E4).
  readonly #owners = new Map<string, Listener[]>();

  readonly #takeEvent: EventTaker;

  #connectionOpen = true;

  public constructor(takeEvent: EventTaker) {
    this.#takeEvent = takeEvent;
  }

  public close(): void {
    this.#connectionOpen = false;
    this.#tellEveryone({ arrived: "closed" });
  }

  public deliver(text: string): void {
    const reading = readHostMessage(text);

    if (!reading.ok) {
      const arrival = { arrived: "refusal", refusal: reading.refusal } as const;

      this.#handOver(reading.refusal.id ?? noOwner, arrival, {
        reason: reading.refusal.failure.message,
        text,
      });
    } else if (reading.value.kind === "event") {
      this.#deliverEvent(text, reading.value);
    } else {
      const owner = reading.value.id ?? noOwner;
      const reason = `No call waits for a ${reading.value.kind} with the id "${owner}".`;

      this.#handOver(owner, { arrived: "message", message: reading.value }, { reason, text });

      // A part of a snapshot changes the view of its Session, as an event does (E3).
      if (reading.value.kind === "snapshot") {
        this.#tellEventListeners();
      }
    }
  }

  public failOnUntakenRefusals(): void {
    if (this.#ownerless.length > nothingYet) {
      throw new Error(describeRefusals(this.#ownerless));
    }
  }

  // Calls the listener with every message for this id until it is done.
  public listenFor(owner: string, listener: Listener): void {
    this.failOnUntakenRefusals();

    if (this.#connectionOpen) {
      this.#owners.set(owner, [...(this.#owners.get(owner) ?? []), listener]);
    } else {
      listener({ arrived: "closed" });
    }
  }

  // Calls the listener after every event the Sessions took, until it is done.
  public listenToEvents(listener: Listener): void {
    this.failOnUntakenRefusals();

    if (this.#connectionOpen) {
      this.#eventListeners.add(listener);
    } else {
      listener({ arrived: "closed" });
    }
  }

  // A frame the reader cannot even be given, such as a binary one, belongs to no call.
  public refuseFrame(reason: string): void {
    this.#breakOn({ reason, text: "" });
  }

  public takeRefusals(): readonly OwnerlessRefusal[] {
    return this.#ownerless.splice(nothingYet);
  }

  #breakOn(refusal: OwnerlessRefusal): void {
    this.#ownerless.push(refusal);
    this.#tellEveryone({ arrived: "broken", description: describeRefusals(this.#ownerless) });
  }

  #deliverEvent(text: string, event: Event): void {
    const reasons = this.#takeEvent(event);

    if (reasons.length > nothingYet) {
      this.#breakOn({ reason: reasons.join(" "), text });

      return;
    }

    this.#tellEventListeners();
  }

  #handOver(owner: string, arrival: Arrival, ifNobody: OwnerlessRefusal): void {
    const [listener, ...later] = this.#owners.get(owner) ?? [];

    if (!listener) {
      this.#breakOn(ifNobody);
    } else if (listener(arrival) === "done") {
      this.#keep(owner, later);
    }
  }

  // Keeps the calls still waiting under an owner, and forgets an owner nobody waits under.
  #keep(owner: string, waiting: readonly Listener[]): void {
    if (waiting.length === nothingYet) {
      this.#owners.delete(owner);
    } else {
      this.#owners.set(owner, [...waiting]);
    }
  }

  // Tells every call that waits for a change of a view that one may have come.
  #tellEventListeners(): void {
    for (const listener of this.#eventListeners) {
      if (listener({ arrived: "event" }) === "done") {
        this.#eventListeners.delete(listener);
      }
    }
  }

  #tellEveryone(arrival: Arrival): void {
    const everyone = [...[...this.#owners.values()].flat(), ...this.#eventListeners];

    this.#owners.clear();
    this.#eventListeners.clear();

    for (const listener of everyone) {
      listener(arrival);
    }
  }
}

export { Inbox, noOwner };

export type { Arrival, Listener, OwnerlessRefusal };
