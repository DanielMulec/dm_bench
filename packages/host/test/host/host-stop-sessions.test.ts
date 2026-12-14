import { attachedClient, codeOf, startSession, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing, statusesOf } from "./views.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { withHost } from "./with-host.ts";

/* The Host's stop and its Sessions: it withdraws every open request and denies it to the Harness,
   goes on to its connections only when every Session has settled, not when the first one has,
   and its report names the Sessions that had a process when it began. */

// The process ends, and the Client sees its Session free.
const endedAndSeen = async (
  client: TestClient,
  process: Readonly<StandInProcess>,
): Promise<void> => {
  process.end();
  await viewWhen(client, process.place.sessionId, showing("ready"));
};

// A Client attached to the first of two Sessions, with a turn running in each.
const twoRunning = async (
  url: string,
): Promise<{ readonly client: TestClient; readonly first: string; readonly second: string }> => {
  const { client, sessionId: first } = await attachedClient(url);
  const second = await startSession(client);

  await Promise.all(
    [first, second].map(async (sessionId) => {
      const sent = await client.request("sendPrompt", { prompt: hello, sessionId });

      return sent;
    }),
  );

  return { client, first, second };
};

/* Stops the Host while two Sessions close their processes, and ends the first process, then the
   second. Between the two, the Client sends a request, which the Host answers while it still
   serves its connections. */
const firstThenSecond = async (
  host: RunningHost,
  standIn: Readonly<StandIn>,
): Promise<{ readonly meanwhile: string; readonly sessionIds: readonly string[] }> => {
  const { client, first, second } = await twoRunning(host.url);
  const stopping = host.stop();

  await viewWhen(client, first, showing("closing"));
  await endedAndSeen(client, standIn.last(first));

  const meanwhile = await client.request("addProject", { path: "/tmp/meanwhile" });

  standIn.last(second).end();
  await stopping;

  return { meanwhile: codeOf(meanwhile), sessionIds: [first, second] };
};

describe("the Host's stop, with a permission request open", () => {
  it("withdraws the request, which the Client still sees, and denies it to the Harness", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { client, first } = await twoRunning(host.url);
      const askId = standIn.last(first).ask("Write");

      await viewWhen(client, first, showing("waitingForAnswer"));

      const stopping = host.stop();

      const view = await viewWhen(client, first, (shown) =>
        statusesOf(shown).includes("withdrawn"),
      );

      await stopping;

      return { answers: standIn.last(first).answers, askId, statuses: statusesOf(view) };
    });

    expect(seen).toStrictEqual({
      answers: [{ askId: seen.askId, decision: "deny" }],
      askId: seen.askId,
      statuses: ["withdrawn"],
    });
  });
});

describe("the report of the Host's stop", () => {
  it("names only the Sessions that had a process when the stop began", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withHost(
      { harness: new StandIn() },
      async (host: RunningHost) => {
        const { client, sessionId } = await attachedClient(host.url);

        await startSession(client);
        await client.request("sendPrompt", { prompt: hello, sessionId });

        return sessionId;
      },
    );

    expect(stopped.sessions).toStrictEqual({ ended: [seen], notConfirmed: [] });
  });
});

describe("the Host's stop, with two Sessions that settle one after the other", () => {
  it("waits for every Session, not only the first that settles, before it closes the connections", async () => {
    expect.hasAssertions();

    // Processes that end only when the test ends them.
    const standIn = new StandIn({ onClose: "never", onInterrupt: "nothing" });

    const { seen, stopped } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const both = await firstThenSecond(host, standIn);

      return both;
    });

    expect({ meanwhile: seen.meanwhile, sessions: stopped.sessions }).toStrictEqual({
      meanwhile: "hostStopping",
      sessions: { ended: seen.sessionIds, notConfirmed: [] },
    });
  });
});
