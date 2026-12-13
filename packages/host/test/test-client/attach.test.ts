import { describe, expect, it } from "vitest";
import type { Script } from "./scripted-peer.ts";
import { talkTo } from "./talk-to.ts";

// The sequence number of the last event the snapshots of these tests hold.
const snapshotSequence = 4;

const nextSequence = 5;

const prompt = {
  content: [{ text: "Say hello.", type: "text" }],
  itemId: "item-1",
  position: 0,
  type: "prompt",
};

// Answers every attach with a snapshot of one part that holds the prompt above.
const snapshotOfOnePart: Script = (message) =>
  message.kind === "attach"
    ? [
        JSON.stringify({
          id: message.id,
          kind: "snapshot",
          last: true,
          part: 1,
          sequence: snapshotSequence,
          sessionId: message.sessionId,
          slices: [{ item: prompt }],
          state: "running",
        }),
      ]
    : [];

describe("attaching to a Session", () => {
  it("give the Session's view from its snapshot, then follow its events", async () => {
    expect.hasAssertions();

    const [attached, followed] = await talkTo(snapshotOfOnePart, async (client, peer) => {
      const view = await client.attach("session-1");

      await peer.send(
        JSON.stringify({
          event: { state: "ready", type: "stateChanged" },
          kind: "event",
          sequence: nextSequence,
          sessionId: "session-1",
        }),
      );

      return [
        view,
        await client.waitForView("session-1", ({ state }) => state === "ready"),
      ] as const;
    });

    expect(attached).toStrictEqual({
      ok: true,
      value: { items: [prompt], sequence: snapshotSequence, state: "running" },
    });
    expect(followed).toStrictEqual({ items: [prompt], sequence: nextSequence, state: "ready" });
  });
});
