import { describe, expect, it } from "vitest";
import type { SessionView } from "@dm-bench/contract";
import { connectTestClient } from "./test-client.ts";
import { turnEnded } from "#test/host/scenes.ts";
import { withTurn } from "#test/host/with-host.ts";
import { within } from "#test/host/steps.ts";

/* E3 of ticket 2's test Client: a wait for a view is woken by what changes the view, the snapshot
   of an attach included, not only by events. */

const twoItems = 2;

const withPromptAndText = (view: SessionView): boolean => view.items.length === twoItems;

// Long enough for an attach on the Mac, far less than a test's time limit.
const waitLimit = 1000;

describe("a wait for a view that the snapshot of an attach meets", () => {
  it("ends when the snapshot has come, with no event after it", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      session.standIn.last(session.sessionId).piece("Hi");
      await turnEnded(session);

      const late = await connectTestClient(session.host.url);
      const waiting = late.waitForView(session.sessionId, withPromptAndText);

      await late.attach(session.sessionId);

      const view = await within(waitLimit, waiting, "still waiting" as const);

      await Promise.all([late.close(), session.client.close()]);

      return view;
    });

    expect(seen).toMatchObject({ items: { length: twoItems } });
  });
});
