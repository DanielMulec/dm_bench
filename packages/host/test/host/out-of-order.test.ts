import { askedFor, stopping, turnEnded } from "./scenes.ts";
import { describe, expect, it } from "vitest";
import { showing, typesOf } from "./views.ts";
import { valueOf, viewWhen } from "./steps.ts";
import type { SessionView } from "@dm-bench/contract";
import { withTurn } from "./with-host.ts";

/* A Harness that reports out of order: a piece or a turn's end when no turn runs, a withdrawal
   of a request it never asked for, a piece while its turn is being stopped. The Host changes
   nothing it should not, and no failure goes unreported. */

const oneItem = 1;

const twoItems = 2;

const afterPrompt = 1;

const moreThan =
  (count: number) =>
  (view: SessionView): boolean =>
    view.items.length > count;

describe("a Harness out of order", () => {
  it("sends a piece when no turn runs: it is dropped and reported", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await turnEnded(session);
      standIn.last(sessionId).piece("stray");
      standIn.last(sessionId).endTurn("A failure after the turn.");

      const view = await viewWhen(client, sessionId, moreThan(oneItem));

      await client.close();

      return { sessionId, types: typesOf(view) };
    });

    expect({ reported, types: seen.types }).toStrictEqual({
      reported: [
        `Session ${seen.sessionId}: The Harness sent a piece of text when no turn ran; it was dropped.`,
      ],
      types: ["prompt", "failure"],
    });
  });
});

describe("a Harness that withdraws out of order", () => {
  it("withdraws a request it never asked for: nothing changes", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await askedFor(session);
      standIn.last(sessionId).withdraw("ask-99");
      standIn.last(sessionId).piece("still here");

      const view = await viewWhen(client, sessionId, moreThan(twoItems));

      await client.close();

      return { state: view.state, types: typesOf(view) };
    });

    expect(seen).toStrictEqual({
      state: "waitingForAnswer",
      types: ["prompt", "permissionRequest", "text"],
    });
  });
});

describe("a Harness whose turn is being stopped", () => {
  it("sends a piece while its turn is being stopped: it still belongs to that turn", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        const { answer: stop } = await stopping(session);
        const { client, sessionId, standIn } = session;
        const process = standIn.last(sessionId);

        process.piece("last words");
        process.endTurn();
        await stop;

        const view = await viewWhen(client, sessionId, showing("ready"));

        await client.close();

        return valueOf({ ok: true, value: view.items.at(afterPrompt) });
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      complete: true,
      itemId: "item-1",
      position: 1,
      text: "last words",
      type: "text",
    });
  });
});
