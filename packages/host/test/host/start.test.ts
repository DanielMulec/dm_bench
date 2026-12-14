import { attachedClient, codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, typesOf } from "./views.ts";
import type { Harness } from "@dm-bench/host";
import type { SessionView } from "@dm-bench/contract";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { startHost } from "@dm-bench/host";
import { testLimits } from "./with-host.ts";

/* A Host started without a failure report: what it would report is dropped, and it goes on
   serving as before. */

const isReady = (view: SessionView): boolean => view.state === "ready";

const isRunning = (view: SessionView): boolean => view.state === "running";

// Starts a Host without a failure report, lets the test act on it, and stops it in every case.
const withUnreportedHost = async <Seen>(
  harness: Harness,
  act: (url: string) => Promise<Seen>,
): Promise<Seen> => {
  const host = valueOf(await startHost({ harness, limits: testLimits }));

  try {
    const seen = await act(host.url);

    return seen;
  } finally {
    await host.stop();
  }
};

describe("a Host started without a failure report", () => {
  it("drops what it would report, and goes on serving", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    const seen = await withUnreportedHost(standIn, async (url) => {
      const { client, sessionId } = await attachedClient(url);

      await client.request("sendPrompt", { prompt: hello, sessionId });
      standIn.last(sessionId).endTurn();
      await viewWhen(client, sessionId, isReady);
      standIn.last(sessionId).piece("stray");

      const again = codeOf(await client.request("sendPrompt", { prompt: hello, sessionId }));
      const view = await viewWhen(client, sessionId, isRunning);

      await client.close();

      return { again, types: typesOf(view) };
    });

    expect(seen).toStrictEqual({ again: "ok", types: ["prompt", "prompt"] });
  });
});
