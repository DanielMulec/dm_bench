import { describe, expect, it } from "vitest";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { startSession } from "./steps.ts";
import { withHost } from "./with-host.ts";

describe("a Client of the Host", () => {
  it("adds a Project, starts a Session and attaches to it, with the URL of the launch", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    const { seen } = await withHost({ harness: standIn }, async (host) => {
      const client = await connectTestClient(host.url);
      const sessionId = await startSession(client);
      const attached = await client.attach(sessionId);

      await client.close();

      return attached;
    });

    expect(seen).toStrictEqual({ ok: true, value: { items: [], sequence: 0, state: "ready" } });
    expect(standIn.processes).toStrictEqual([]);
  });
});
