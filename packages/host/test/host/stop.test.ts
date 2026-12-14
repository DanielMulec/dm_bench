import { describe, expect, it } from "vitest";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { hello } from "./views.ts";
import { knockSlowly } from "./knock.ts";
import { openRawClient } from "./raw-client.ts";
import { startSession } from "./steps.ts";
import { withHost } from "./with-host.ts";

/* The Host's stop, as its Clients and the stand-in see it. */

describe("the Host's stop", () => {
  it("closes a connected Client with 1001, and leaves no background work open", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withHost(
      { harness: new StandIn() },
      async (host: RunningHost) => {
        const raw = await openRawClient(host.url);
        const report = host.stop();
        const closed = await raw.closed;

        return { closed, report: await report };
      },
    );

    expect({
      closed: seen.closed,
      connections: stopped.connections,
      unsettled: stopped.unsettled,
    }).toStrictEqual({
      closed: { code: 1001, reason: "The Host is stopping." },
      connections: { closed: 1, cutOff: 0 },
      unsettled: [],
    });
  });

  it("refuses with 503 an upgrade that arrives while the Sessions close", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.behave({ onClose: "never", onInterrupt: "endTurn" });

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const client = await connectTestClient(host.url);
      const sessionId = await startSession(client);

      await client.request("sendPrompt", { prompt: hello, sessionId });

      const slow = await knockSlowly(host.url);
      const report = host.stop();
      const answer = await slow.finish();

      await report;

      return answer;
    });

    expect(seen).toStrictEqual({
      answer: "refused",
      body: JSON.stringify({ code: "hostStopping", message: "The Host is stopping." }),
      status: 503,
    });
  });
});
