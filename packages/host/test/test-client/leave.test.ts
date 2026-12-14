import { describe, expect, it } from "vitest";
import type { Script } from "./scripted-peer.ts";
import { connectTestClient } from "./test-client.ts";
import { startScriptedPeer } from "./scripted-peer.ts";
import { talkTo } from "./talk-to.ts";
import { within } from "#test/host/steps.ts";

/* A test Client that leaves at once, without waiting for the answers still to come, as a window
   that is closed does, and a test Client that tells when its connection has closed, whichever
   side closed it. The stress test needs both. */

const silence: Script = () => [];

// Long enough for a close on the Mac, far less than a test's time limit.
const waitLimit = 1000;

describe("a test Client that leaves at once", () => {
  it("ends a request still waiting with connectionClosed", async () => {
    expect.hasAssertions();

    const answered = await talkTo(silence, async (client) => {
      const waiting = client.request("addProject", { path: "/tmp/a-project" });

      await client.leave();

      return within(waitLimit, waiting, "still waiting");
    });

    expect(answered).toMatchObject({ failure: { code: "connectionClosed" }, ok: false });
  });
});

describe("a test Client whose connection the other side closes", () => {
  it("tells that its connection has closed", async () => {
    expect.hasAssertions();

    const peer = await startScriptedPeer(silence);
    const client = await connectTestClient(peer.url);

    await peer.stop();

    const closed = await within(waitLimit, client.closed(), "still open");

    await client.close();

    expect(closed).toBe("closed");
  });
});
