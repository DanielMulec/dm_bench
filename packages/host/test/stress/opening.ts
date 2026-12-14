import { startSession, valueOf, within } from "#test/host/steps.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { startHost } from "@dm-bench/host";

/* The start of a run of the stress test: a Host with small limits and a new stand-in, a Project
   with the Sessions, the observer and the generated Clients, each attached to every Session. */

// Limits small enough for many runs in a few seconds.
const hostLimits = { connections: 40, heartbeat: 60_000, process: 40, turnStop: 40, work: 40 };

/* How long the run waits, in ms: for one thing; for all the waits of the sequence together; for
   the Sessions and Clients at its start; and for its end, after the sequence. With the cleanup's
   2 s, a run ends within about 8.5 s whatever the Host does. */
const waits = { end: 3000, one: 400, opening: 1500, sequence: 2000 } as const;

interface StageParts {
  // The generated Clients, connected and attached to every Session.
  readonly clients: readonly TestClient[];
  readonly host: RunningHost;
  readonly observer: TestClient;
  // What the Host gave its failure report.
  readonly reported: readonly string[];
  readonly sessionIds: readonly string[];
  readonly standIn: Readonly<StandIn>;
}

interface Started {
  readonly host: RunningHost;
  readonly reported: readonly string[];
  readonly standIn: Readonly<StandIn>;
}

// A Client connected to the Host and attached to every Session.
const attachedToAll = async (url: string, sessionIds: readonly string[]): Promise<TestClient> => {
  const client = await connectTestClient(url);

  await Promise.all(sessionIds.map(async (sessionId) => valueOf(await client.attach(sessionId))));

  return client;
};

const started = async (): Promise<Started> => {
  const reported: string[] = [];
  const standIn = new StandIn();

  const host = valueOf(
    await startHost({
      harness: standIn,
      limits: hostLimits,
      reportFailure: (message) => {
        reported.push(message);
      },
    }),
  );

  return { host, reported, standIn };
};

// The Sessions, the observer attached to every one, and the generated Clients.
const peopled = async (
  { host, reported, standIn }: Started,
  sessions: number,
  clients: number,
): Promise<StageParts> => {
  const observer = await connectTestClient(host.url);

  const sessionIds = await Promise.all(
    Array.from({ length: sessions }, async () => {
      const sessionId = await startSession(observer);

      return sessionId;
    }),
  );

  const [, generated] = await Promise.all([
    Promise.all(sessionIds.map(async (sessionId) => valueOf(await observer.attach(sessionId)))),
    Promise.all(
      Array.from({ length: clients }, async () => {
        const client = await attachedToAll(host.url, sessionIds);

        return client;
      }),
    ),
  ]);

  return { clients: generated, host, observer, reported, sessionIds, standIn };
};

const openStage = async (sessions: number, clients: number): Promise<StageParts> => {
  const host = await started();

  try {
    const parts = await within(waits.opening, peopled(host, sessions, clients), "late" as const);

    if (parts === "late") {
      throw new Error(`The run could not begin within ${waits.opening} ms.`);
    }

    return parts;
  } catch (error) {
    // The run cannot begin; the Host it started must not outlive it.
    await within(waits.one, host.host.stop(), "late");

    throw error;
  }
};

export { hostLimits, openStage, waits };

export type { StageParts };
