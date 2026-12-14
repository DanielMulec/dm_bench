import { describe, expect, it } from "vitest";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { beginUpgrade } from "./knock.ts";
import { withHost } from "./with-host.ts";
import { within } from "./steps.ts";

/* An upgrade request begun by hand and finished later, as the stress test sends one: the answer
   comes as soon as its head has come, also when it is the switch to a WebSocket that stays open,
   and the test ends the connection itself or sees the Host close it. */

// Long enough for an answer on the Mac, far less than a test's time limit.
const waitLimit = 1000;

describe("an upgrade begun by hand and finished later", () => {
  it("is answered with the switch to a WebSocket while the Host serves, and stays open until the test ends it", async () => {
    expect.hasAssertions();

    const { seen } = await withHost({ harness: new StandIn() }, async (host: RunningHost) => {
      const upgrading = await beginUpgrade(host.url);
      const answer = await within(waitLimit, upgrading.finish(), "late");
      const openAfterIt = await within(waitLimit, upgrading.closed, "open");

      upgrading.end();

      return { answer, closed: await within(waitLimit, upgrading.closed, "open"), openAfterIt };
    });

    expect(seen).toStrictEqual({
      answer: { answer: "upgraded" },
      closed: "closed",
      openAfterIt: "open",
    });
  });
});
