import type { Result, SessionView } from "@dm-bench/contract";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

/* Steps that many tests of the Host take before they come to what they test. A step that fails
   ends the test with the failure's words, so that the test itself has no branch. */

// The value of a result that must have worked.
const valueOf = <Value>(result: Result<Value, string>): Value => {
  if (!result.ok) {
    throw new Error(`${result.failure.code}: ${result.failure.message}`);
  }

  return result.value;
};

const addressLine = z.object({ url: z.string() });

// The address a Client connects to, from the one JSON line the Host's program writes first.
const urlIn = (line: string): string => addressLine.parse(JSON.parse(line)).url;

// The code of a result's failure, or "ok" when it worked.
const codeOf = (result: Result<unknown, string>): string =>
  result.ok ? "ok" : result.failure.code;

// Adds a Project and starts a Session in it, and gives the Session's id.
const startSession = async (client: TestClient, path = "/tmp/a-project"): Promise<string> => {
  const { projectId } = valueOf(await client.request("addProject", { path }));
  const { sessionId } = valueOf(await client.request("startSession", { projectId }));

  return sessionId;
};

// A test Client connected to the Host and attached to a new Session of its own.
interface Attached {
  readonly client: TestClient;
  readonly sessionId: string;
}

const attachedClient = async (url: string): Promise<Attached> => {
  const client = await connectTestClient(url);
  const sessionId = await startSession(client);

  valueOf(await client.attach(sessionId));

  return { client, sessionId };
};

/* What a promise settles with, or `late` when it has not settled within `ms`, so that a test that
   waits for something that does not come fails with what it saw instead of its time limit. */
const within = async <Value, Late>(
  ms: number,
  promise: Readonly<Promise<Value>>,
  late: Late,
): Promise<Late | Value> => {
  const timer = new AbortController();

  try {
    const first = await Promise.race([promise, sleep(ms, late, { signal: timer.signal })]);

    return first;
  } finally {
    timer.abort();
  }
};

// How long a test waits for a view, well within the time limit of a test.
const viewLimit = 2000;

/* The view of a Session once it meets the condition. When it does not within the limit, the
   test fails with the view as it is, so that its failure shows what the Client saw. */
const viewWhen = async (
  client: TestClient,
  sessionId: string,
  condition: (view: SessionView) => boolean,
): Promise<SessionView> => {
  const view = await within(viewLimit, client.waitForView(sessionId, condition), "late" as const);

  if (view === "late") {
    throw new Error(
      `The view never met the condition. It is: ${JSON.stringify(client.view(sessionId))}`,
    );
  }

  return view;
};

export { attachedClient, codeOf, startSession, urlIn, valueOf, viewWhen, within };

export type { Attached };
