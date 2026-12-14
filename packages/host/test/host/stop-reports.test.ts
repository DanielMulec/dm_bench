import { attachedClient, codeOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing } from "./views.ts";
import { withHost, withTurn } from "./with-host.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { openRawClient } from "./raw-client.ts";

/* The Host's stop, as its report and its failure report tell it: every connection that closed is
   counted, and a failure that arises once no Client can be shown it any more is reported. */

describe("the Host's stop, with several Clients", () => {
  it("counts every connection that closed when asked", async () => {
    expect.hasAssertions();

    const { stopped } = await withHost({ harness: new StandIn() }, async (host: RunningHost) => {
      const clients = await Promise.all([connectTestClient(host.url), openRawClient(host.url)]);

      return clients.length;
    });

    expect(stopped.connections).toStrictEqual({ closed: 2, cutOff: 0 });
  });
});

describe("the Host's stop, while its connections close", () => {
  it("reports a failure of a Session that no Client can be shown any more", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.behave({ onClose: "never", onInterrupt: "nothing" });

    const { reported, seen, stopped } = await withHost(
      { harness: standIn },
      async (host: RunningHost) => {
        const { client, sessionId } = await attachedClient(host.url);

        await client.request("sendPrompt", { prompt: hello, sessionId });
        await viewWhen(client, sessionId, showing("running"));

        // A second connection, which says when the Host has begun to close its connections.
        const watcher = await openRawClient(host.url);
        const stopping = host.stop();

        await watcher.closed;
        standIn.last(sessionId).end("It crashed late.");
        await stopping;

        return sessionId;
      },
    );

    expect({ reported, sessions: stopped.sessions }).toStrictEqual({
      reported: [`Session ${seen}: The Harness's process ended: It crashed late.`],
      sessions: { ended: [seen], notConfirmed: [] },
    });
  });
});

describe("the report of the Host's stop, after a close that a Client asked for was not confirmed", () => {
  it("names the Session, whose process is still not confirmed ended", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withTurn(
      async ({ client, sessionId }) => {
        await client.request("stopTurn", { sessionId });

        // The second stop closes the process, which never confirms its end.
        const closed = await client.request("stopTurn", { sessionId });

        await client.close();

        return { closed: codeOf(closed), sessionId };
      },
      { behaviour: { onClose: "never", onInterrupt: "nothing" } },
    );

    expect({
      closed: seen.closed,
      notConfirmed: stopped.sessions.notConfirmed.map(({ sessionId }) => sessionId),
    }).toStrictEqual({ closed: "stopNotConfirmed", notConfirmed: [seen.sessionId] });
  });
});

describe("the Host's stop, while a turn runs", () => {
  it("closes the process without interrupting the turn first (ADR 0012)", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withTurn(async ({ client, sessionId, standIn }) => {
      await client.close();

      return { process: standIn.last(sessionId), sessionId };
    });

    expect({
      closes: seen.process.closes,
      ended: stopped.sessions.ended,
      interrupts: seen.process.interrupts,
    }).toStrictEqual({ closes: 1, ended: [seen.sessionId], interrupts: 0 });
  });
});

// Far longer than a stop takes when it does not wait for it, in ms.
const longConnectionLimit = 3000;

// A stop that waits for no limit ends well below it.
const wellBelow = 1000;

describe("the Host's stop, once every connection has closed", () => {
  it("goes on at once, without waiting for the connection limit", async () => {
    expect.hasAssertions();

    const { stopped } = await withHost(
      { harness: new StandIn(), limits: { connections: longConnectionLimit } },
      async (host: RunningHost) => {
        const clients = await Promise.all([connectTestClient(host.url), openRawClient(host.url)]);

        return clients.length;
      },
    );

    expect({ closed: stopped.connections, quick: stopped.took < wellBelow }).toStrictEqual({
      closed: { closed: 2, cutOff: 0 },
      quick: true,
    });
  });
});
