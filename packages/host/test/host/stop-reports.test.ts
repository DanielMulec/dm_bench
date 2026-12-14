import { attachedClient, codeOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { withHost, withTurn } from "./with-host.ts";
import type { RunningHost } from "@dm-bench/host";
import type { SessionView } from "@dm-bench/contract";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { hello } from "./views.ts";
import { openRawClient } from "./raw-client.ts";

/* The Host's stop, as its report and its failure report tell it: every connection that closed is
   counted, and a failure that arises once no Client can be shown it any more is reported. */

const isRunning = (view: SessionView): boolean => view.state === "running";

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
        await viewWhen(client, sessionId, isRunning);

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
