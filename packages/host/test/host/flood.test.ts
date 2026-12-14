import { attachedClient, codeOf, valueOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, textLengthOf } from "./views.ts";
import { withHost, withTurn } from "./with-host.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";

/* A Harness that floods the Host with output does not hold the Host's one thread: between the
   pieces already waiting in a process's output, the Host's other events take their turn, a
   Client's request and the Host's stop. The tests count the pieces a Client saw, not time. */

// Far more pieces than the Host takes in a row before other events get their turn.
const burst = 20_000;

// Each piece is one character, so that the text's length counts the pieces.
const piece = "x";

// Well within the time limit of a test; the stop with the test's limits takes under a second.
const stopLimit = 3000;

const none = 0;

describe("a burst of output waiting in a Harness process", () => {
  it("lets the Host answer a Client's request before the burst's last piece", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      const process = standIn.last(sessionId);

      for (const text of Array.from({ length: burst }, () => piece)) {
        process.piece(text);
      }

      // A request that does not touch the Session whose process floods.
      const added = await client.request("addProject", { path: "/tmp/another-project" });
      const piecesBefore = textLengthOf(valueOf(client.view(sessionId)));

      await viewWhen(client, sessionId, (view) => textLengthOf(view) === burst);

      return { added: codeOf(added), piecesBefore };
    });

    expect(seen.added).toBe("ok");
    expect(seen.piecesBefore).toBeLessThan(burst);
  });
});

describe("a Harness whose output never runs dry", () => {
  it("cannot keep the Host from stopping within its limits", async () => {
    expect.hasAssertions();

    // A process that floods and does not end when the Host closes it.
    const standIn = new StandIn({ onClose: "never", onInterrupt: "nothing" });

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { client, sessionId } = await attachedClient(host.url);

      await client.request("sendPrompt", { prompt: hello, sessionId });

      const process = standIn.last(sessionId);

      process.flood(piece);
      // The flood has reached the Client, so the Host is reading it when the stop comes.
      await viewWhen(client, sessionId, (view) => textLengthOf(view) > none);

      const stopped = await within(stopLimit, host.stop(), "late" as const);

      process.end();

      return { sessionId, stopped };
    });

    expect(seen.stopped).toMatchObject({
      sessions: { ended: [], notConfirmed: [{ sessionId: seen.sessionId }] },
    });
  });
});
