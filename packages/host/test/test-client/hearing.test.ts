import type { Reading, SessionNow, SessionView } from "@dm-bench/contract";
import { describe, expect, it } from "vitest";
import { smallestMessageLimit, snapshotParts, writeMessage } from "@dm-bench/contract";
import type { Script } from "./scripted-peer.ts";
import { talkTo } from "./talk-to.ts";
import { within } from "#test/host/steps.ts";

/* E7 and E8 of ticket 2's test Client: a call made after the test Client broke sends nothing,
   and a call whose reading of an arrival throws fails alone, while the test Client goes on
   receiving. */

// A response with an id no call waits for: the test Client refuses it and breaks.
const unowned = JSON.stringify({ id: "nobody", kind: "response", ok: true, value: {} });

const silence: Script = () => [];

// What the peer read, as a test can compare it: the kind of each message, or "refused".
const kindsOf = (readings: readonly Reading<{ readonly kind: string }>[]): readonly string[] =>
  readings.map((reading) => (reading.ok ? reading.value.kind : "refused"));

describe("a call after the test Client broke on a message no call waited for", () => {
  it("fails without sending its frame", async () => {
    expect.hasAssertions();

    const kinds = await talkTo(silence, async (client, peer) => {
      const waiting = client.request("addProject", { path: "/tmp/first" });

      await peer.send(unowned);

      await expect(waiting).rejects.toThrow("no call waited for");
      await expect(client.request("addProject", { path: "/tmp/second" })).rejects.toThrow(
        "no call waited for",
      );

      client.takeRefusals();
      await client.settle();

      return kindsOf(peer.received());
    });

    // The first request, then the settle's message of an unknown kind, which the peer refuses.
    expect(kinds).toStrictEqual(["request", "refused"]);
  });
});

const session: SessionNow = { items: [], sequence: 1, sessionId: "session-1", state: "running" };

const snapshotOfTheSession: Script = (message) => {
  const parts = snapshotParts(message.id, session, smallestMessageLimit);

  return message.kind === "attach" && parts.ok ? parts.value.map((part) => writeMessage(part)) : [];
};

const nowReady = writeMessage({
  event: { state: "ready", type: "stateChanged" },
  kind: "event",
  sequence: 2,
  sessionId: "session-1",
});

const throwsWhenReady = ({ state }: SessionView): boolean => {
  if (state === "ready") {
    throw new Error("The condition broke.");
  }

  return false;
};

// Long enough for a message to arrive on the Mac, far less than a test's time limit.
const waitLimit = 1000;

describe("a wait for a view whose condition throws", () => {
  it("fails with the condition's error, and the test Client goes on receiving", async () => {
    expect.hasAssertions();

    const settled = await talkTo(snapshotOfTheSession, async (client, peer) => {
      await client.attach("session-1");

      const waiting = client.waitForView("session-1", throwsWhenReady);

      await peer.send(nowReady);

      await expect(within(waitLimit, waiting, "still waiting")).rejects.toThrow(
        "The condition broke.",
      );

      return within(waitLimit, client.settle(), "still waiting");
    });

    expect(settled).toBeUndefined();
  });
});
