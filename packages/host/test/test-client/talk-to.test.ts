import { describe, expect, it } from "vitest";
import type { Script } from "./scripted-peer.ts";
import { talkTo } from "./talk-to.ts";

/* E6 of ticket 2's test Client: when the test's own act fails, that failure is the one the test
   sees, even when closing the Client afterwards fails too. */

const silence: Script = () => [];

// A response with an id no call waits for: the test Client refuses it, and its close fails.
const unowned = JSON.stringify({ id: "nobody", kind: "response", ok: true, value: {} });

describe("talkTo, when the test's act fails and the close fails as well", () => {
  it("rejects with the act's own failure", async () => {
    expect.hasAssertions();

    await expect(
      talkTo(silence, async (_client, peer) => {
        await peer.send(unowned);

        throw new Error("The act's own failure.");
      }),
    ).rejects.toThrow("The act's own failure.");
  });
});
