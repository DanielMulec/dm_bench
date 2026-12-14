import type { Ledger } from "./ledger.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { waits } from "./opening.ts";
import { within } from "#test/host/steps.ts";

/* The generated Clients of a run, each in a slot of its own: connected or connecting, or gone;
   and the Sessions each connection attached to, kept by the connection, so that an attach that
   answers after its slot connected anew does not count for the new connection. A connection begun after stop() was called must be refused;
   one begun before may be refused too, when the stop came first; a refusal while the Host
   serves is wrong. */

interface Slot {
  readonly connection: Readonly<Promise<TestClient | "refused">>;
  readonly left: boolean;
}

// A Client that the run holds, by its name in the words of a failure.
interface Named {
  readonly client: TestClient;
  readonly name: string;
  readonly sessions: Readonly<ReadonlySet<string>>;
}

// A Client in its slot, connected or not.
interface Held extends Omit<Named, "client"> {
  readonly client: TestClient | "refused";
}

interface SlotParts {
  readonly ledger: Readonly<Ledger>;
  readonly stopCalled: () => boolean;
  readonly url: string;
  // Waits within the run's limits; gives "late" and keeps the problem when the work does not end.
  readonly wait: <Value>(work: Readonly<Promise<Value>>, label: string) => Promise<Value | "late">;
}

const gone: Slot = { connection: Promise.resolve("refused"), left: true };

const connectOrRefused = async (url: string): Promise<TestClient | "refused"> => {
  try {
    const client = await connectTestClient(url);

    return client;
  } catch {
    return "refused";
  }
};

const leaveWhenConnected = async (
  connection: Readonly<Promise<TestClient | "refused">>,
): Promise<void> => {
  const client = await connection;

  if (client !== "refused") {
    await client.leave();
  }
};

class Slots {
  // The Sessions each connection attached to.
  readonly #attached = new Map<TestClient, ReadonlySet<string>>();

  readonly #parts: SlotParts;

  readonly #slots = new Map<number, Slot>();

  public constructor(
    parts: SlotParts,
    clients: readonly TestClient[],
    sessionIds: readonly string[],
  ) {
    this.#parts = parts;

    for (const [number, client] of clients.entries()) {
      this.#attached.set(client, new Set(sessionIds));
      this.#slots.set(number, { connection: Promise.resolve(client), left: false });
    }
  }

  // The Client in a slot, when it is connected; the run waits for its connection within a limit.
  public async clientOf(number: number): Promise<TestClient | "none"> {
    const slot = this.#slots.get(number) ?? gone;

    if (slot.left) {
      return "none";
    }

    const client = await this.#parts.wait(slot.connection, `client ${number} connecting`);

    return client === "late" || client === "refused" ? "none" : client;
  }

  // Connects a Client anew; a connection it still has leaves at once. The run does not wait here.
  public connect(number: number, label: string): void {
    const slot = this.#slots.get(number) ?? gone;

    if (!slot.left) {
      this.#parts.ledger.track(`${label}, leaving first`, leaveWhenConnected(slot.connection));
    }

    const connection = connectOrRefused(this.#parts.url);
    const begunAfterStop = this.#parts.stopCalled();

    this.#slots.set(number, { connection, left: false });
    this.#parts.ledger.track(label, connection, (client) => {
      this.#judge(label, client, begunAfterStop);
    });
  }

  public leave(number: number): void {
    this.#slots.set(number, { ...(this.#slots.get(number) ?? gone), left: true });
  }

  public markAttached(client: TestClient, sessionId: string): void {
    this.#attached.set(client, new Set([...(this.#attached.get(client) ?? []), sessionId]));
  }

  // The Clients that have not left and are connected, each with the Sessions it attached to.
  public async named(): Promise<readonly Named[]> {
    const slots = await Promise.all(
      [...this.#slots].map(async ([number, { connection, left }]: readonly [number, Slot]) => ({
        client: left ? "refused" : await within(waits.one, connection, "refused" as const),
        name: `client ${number}`,
      })),
    );

    return slots.flatMap(({ client, name }: Omit<Held, "sessions">) =>
      client === "refused"
        ? []
        : [{ client, name, sessions: this.#attached.get(client) ?? new Set<string>() }],
    );
  }

  #judge(label: string, client: TestClient | "refused", begunAfterStop: boolean): void {
    if (client === "refused") {
      this.#parts.ledger.refused(label, this.#parts.stopCalled());
    }

    if (client !== "refused" && begunAfterStop) {
      this.#parts.ledger.problem(
        `${label}: the Host accepted a connection after stop() was called.`,
      );
    }
  }
}

export { Slots };

export type { Named };
