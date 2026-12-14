import { describe, expect, it } from "vitest";
import type { Script } from "./scripted-peer.ts";
import { connectTestClient } from "./test-client.ts";
import { startScriptedPeer } from "./scripted-peer.ts";
import { within } from "#test/host/steps.ts";

/* E9 of ticket 2's test Client: a script of the scripted peer that throws fails the peer's stop
   with its error, leaves no rejection that nobody handles, and the peer still stops listening. */

const breaks: Script = () => {
  throw new Error("The script broke.");
};

// Long enough for an answer on the Mac, far less than a test's time limit.
const waitLimit = 1000;

describe("a scripted peer whose script throws", () => {
  it("closes that connection, and its stop fails with the script's error after it stopped listening", async () => {
    expect.hasAssertions();

    const peer = await startScriptedPeer(breaks);
    const client = await connectTestClient(peer.url);

    const answered = await within(
      waitLimit,
      client.request("addProject", { path: "/tmp/a-project" }),
      "still waiting",
    );

    await expect(peer.stop()).rejects.toThrow("The script broke.");
    await expect(connectTestClient(peer.url)).rejects.toThrow("could not connect");

    await client.close();

    expect(answered).toMatchObject({ failure: { code: "connectionClosed" }, ok: false });
  });
});
