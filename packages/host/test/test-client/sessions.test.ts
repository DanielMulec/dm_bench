import type { Item, SessionNow } from "@dm-bench/contract";
import { describe, expect, it } from "vitest";
import {
  itemPutEvents,
  smallestMessageLimit,
  snapshotParts,
  writeMessage,
} from "@dm-bench/contract";
import type { AttachResult } from "./sessions.ts";
import type { Script } from "./scripted-peer.ts";
import type { TestClient } from "./test-client.ts";
import { connectTestClient } from "./test-client.ts";
import { talkTo } from "./talk-to.ts";

const unknownSession = { code: "unknownSession", message: "No such Session." } as const;

/* The peer answers an attach the way a Host does, with the contract's own parts at the smallest
   limit, from the Sessions the test gives it as they are at that moment. */
const snapshotsOf =
  (sessions: () => readonly SessionNow[]): Script =>
  (message) => {
    if (message.kind !== "attach") {
      return [];
    }

    const session = sessions().find(({ sessionId }) => sessionId === message.sessionId);

    if (!session) {
      return [
        writeMessage({ failure: unknownSession, id: message.id, kind: "response", ok: false }),
      ];
    }

    const parts = snapshotParts(message.id, session, smallestMessageLimit);

    return parts.ok ? parts.value.map((part) => writeMessage(part)) : [];
  };

// Attaches the test Client to one Session and gives the result.
const attachTo =
  (sessionId: string) =>
  async (client: TestClient): Promise<AttachResult> => {
    const result = await client.attach(sessionId);

    return result;
  };

// An answer far larger than the smallest limit, so that it travels in portions.
const longAnswer: Item = {
  complete: true,
  itemId: "item-2",
  position: 1,
  text: "Hello, and welcome. ".repeat(smallestMessageLimit),
  type: "text",
};

const prompt: Item = {
  content: [{ text: "Say hello at length.", type: "text" }],
  itemId: "item-1",
  position: 0,
  type: "prompt",
};

const sessionOne: SessionNow = {
  items: [prompt, longAnswer],
  sequence: 4,
  sessionId: "session-1",
  state: "running",
};

const sessionTwo: SessionNow = { items: [], sequence: 9, sessionId: "session-2", state: "running" };

const onePart = 1;

const partsOfSessionOne = snapshotParts("attach-1", sessionOne, smallestMessageLimit);

const partCountOfSessionOne = partsOfSessionOne.ok ? partsOfSessionOne.value.length : onePart;

const stateChanged = (sessionId: string, sequence: number): string =>
  writeMessage({
    event: { state: "ready", type: "stateChanged" },
    kind: "event",
    sequence,
    sessionId,
  });

const nextAfter = (session: SessionNow): number => session.sequence + onePart;

describe("a large Session", () => {
  it("arrive whole from a snapshot in several parts", async () => {
    expect.hasAssertions();

    const view = await talkTo(
      snapshotsOf(() => [sessionOne]),
      attachTo("session-1"),
    );

    expect(partCountOfSessionOne).toBeGreaterThan(onePart);
    expect(view).toStrictEqual({
      ok: true,
      value: { items: [prompt, longAnswer], sequence: sessionOne.sequence, state: "running" },
    });
  });
});

describe("many Sessions", () => {
  it("keep the events of one Session out of the view of another", async () => {
    expect.hasAssertions();

    const [one, two] = await talkTo(
      snapshotsOf(() => [sessionOne, sessionTwo]),
      async (client, peer) => {
        await client.attach("session-1");
        await client.attach("session-2");
        await peer.send(stateChanged("session-2", nextAfter(sessionTwo)));
        await client.waitForView("session-2", ({ state }) => state === "ready");

        return [client.view("session-1"), client.view("session-2")] as const;
      },
    );

    expect(one).toMatchObject({
      ok: true,
      value: { sequence: sessionOne.sequence, state: "running" },
    });
    expect(two).toMatchObject({
      ok: true,
      value: { sequence: nextAfter(sessionTwo), state: "ready" },
    });
  });

  it("fail an attach to a Session the Host does not know with its typed failure", async () => {
    expect.hasAssertions();

    const result = await talkTo(
      snapshotsOf(() => []),
      attachTo("session-9"),
    );

    expect(result).toStrictEqual({ failure: unknownSession, ok: false });
  });

  it("refuse an event of a Session the test Client did not attach to", async () => {
    expect.hasAssertions();

    const refusals = await talkTo(
      snapshotsOf(() => []),
      async (client, peer) => {
        await peer.send(stateChanged("session-9", onePart));

        await expect(client.close()).rejects.toThrow("did not attach to Session session-9");

        return client.takeRefusals();
      },
    );

    expect(refusals.map(({ reason }) => reason)).toStrictEqual([
      "The test Client did not attach to Session session-9.",
    ]);
  });
});

const secondAttach = 2;

/* The peer answers the second attach to Session 1 with an event of the Session between the first
   two parts of its snapshot, which the contract does not allow (E5). */
const eventInsideTheSecondSnapshot = (): Script => {
  const answer = snapshotsOf(() => [sessionOne]);
  let attaches = 0;

  return (message) => {
    const [first = "", ...rest] = answer(message);

    if (message.kind === "attach") {
      attaches += onePart;
    }

    return attaches === secondAttach
      ? [first, stateChanged("session-1", nextAfter(sessionOne)), ...rest]
      : [first, ...rest];
  };
};

describe("a Client that attaches again", () => {
  it("refuses an event that comes between the parts of the new snapshot", async () => {
    expect.hasAssertions();

    const [firstReason] = await talkTo(eventInsideTheSecondSnapshot(), async (client) => {
      await client.attach("session-1");

      await expect(client.attach("session-1")).rejects.toThrow("between the parts");
      await expect(client.close()).rejects.toThrow("between the parts");

      return client.takeRefusals().map(({ reason }) => reason);
    });

    expect(firstReason).toBe(
      "An event of Session session-1 came between the parts of its snapshot.",
    );
  });
});

// A second long answer that the Host puts while the first Client follows the Session.
const laterAnswer: Item = { ...longAnswer, itemId: "item-3", position: 2 };

const putLaterAnswer = itemPutEvents(
  { item: laterAnswer, sequence: nextAfter(sessionOne), sessionId: "session-1" },
  smallestMessageLimit,
);

const eventsAfterSessionOne = [
  ...(putLaterAnswer.ok ? putLaterAnswer.value.map((message) => writeMessage(message)) : []),
  stateChanged(
    "session-1",
    nextAfter(sessionOne) + (putLaterAnswer.ok ? putLaterAnswer.value.length : onePart),
  ),
];

describe("a late Client", () => {
  it("see the same as a Client that was there from the start", async () => {
    expect.hasAssertions();

    let now = sessionOne;

    const [early, late] = await talkTo(
      snapshotsOf(() => [now]),
      async (client, peer) => {
        await client.attach("session-1");

        await peer.send(...eventsAfterSessionOne);

        const followed = await client.waitForView("session-1", ({ state }) => state === "ready");

        now = {
          ...sessionOne,
          items: [...sessionOne.items, laterAnswer],
          sequence: followed.sequence,
          state: "ready",
        };

        const lateClient = await connectTestClient(peer.url);
        const attached = await lateClient.attach("session-1");

        await lateClient.close();

        return [followed, attached] as const;
      },
    );

    expect(late).toStrictEqual({ ok: true, value: early });
    expect(early.items).toStrictEqual([prompt, longAnswer, laterAnswer]);
  });
});
