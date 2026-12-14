import { codeOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing } from "./views.ts";
import { withSession, withTurn } from "./with-host.ts";
import type { SessionView } from "@dm-bench/contract";
import type { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { turnEnded } from "./scenes.ts";

/* What a Harness reports while the Host waits for a stop to be confirmed: a piece of text, the
   end of its process with an error, the failure of an interrupt of an earlier stop. Each lands
   where the table says, and nothing goes unreported. */

const textsOf = (view: SessionView): readonly SessionView["items"][number][] =>
  view.items.filter((item) => item.type === "text");

const oneFailure = 1;

const withAFailure = (view: SessionView): boolean => failuresOf(view).length === oneFailure;

const notConfirmed =
  "The Harness did not confirm the stop within 0.3 s. It may still be working; a second stop asks the Harness to close its process.";

/* A turn whose stop was not confirmed, then a second stop, which closes the process. Gives the
   answers to both stops once the process has ended (`end`). */
const closedWithATurn = async (
  client: TestClient,
  sessionId: string,
  end: () => void,
): Promise<readonly string[]> => {
  await client.request("sendPrompt", { prompt: hello, sessionId });

  const first = await client.request("stopTurn", { sessionId });
  const second = client.request("stopTurn", { sessionId });

  await viewWhen(client, sessionId, showing("closing"));
  end();

  return [codeOf(first), codeOf(await second)];
};

// A turn that the Client stops; `end` acts as the Harness meanwhile. Gives the stop's answer.
const stoppedOnce = async <Seen>(
  client: TestClient,
  sessionId: string,
  end: () => Promise<Seen>,
): Promise<{ readonly answer: string; readonly seen: Seen }> => {
  await client.request("sendPrompt", { prompt: hello, sessionId });

  const stop = client.request("stopTurn", { sessionId });

  await viewWhen(client, sessionId, showing("stopping"));

  const seen = await end();

  return { answer: codeOf(await stop), seen };
};

describe("a process that is being closed, and ends with an error", () => {
  it("frees the Session, shows the error, and confirms the stop", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(
      async ({ client, sessionId, standIn }) => {
        const answers = await closedWithATurn(client, sessionId, () => {
          standIn.last(sessionId).end("It crashed while closing.");
        });

        const view = await viewWhen(client, sessionId, showing("ready"));

        await client.close();

        return { answers, failures: failuresOf(view) };
      },
      { behaviour: { onClose: "never", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      answers: ["stopNotConfirmed", "ok"],
      failures: [notConfirmed, "The Harness's process ended: It crashed while closing."],
    });
  });
});

describe("a process that is being closed, and sends a piece", () => {
  it("while the turn of the stop still runs: the piece is the turn's text", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withSession(
      async ({ client, sessionId, standIn }) => {
        await closedWithATurn(client, sessionId, () => {
          standIn.last(sessionId).piece("last words");
          standIn.last(sessionId).end();
        });

        const view = await viewWhen(client, sessionId, showing("ready"));

        await client.close();

        return textsOf(view);
      },
      { behaviour: { onClose: "never", onInterrupt: "nothing" } },
    );

    expect({ reported, texts: seen }).toStrictEqual({
      reported: [],
      texts: [{ complete: true, itemId: "item-2", position: 2, text: "last words", type: "text" }],
    });
  });

  it("when no turn runs, during the Host's stop: the piece is dropped and reported", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withTurn(
      async (session) => {
        const { host, sessionId, standIn } = session;

        await turnEnded(session);

        const stopped = host.stop();

        standIn.last(sessionId).piece("stray");
        standIn.last(sessionId).end();
        await stopped;

        return sessionId;
      },
      { behaviour: { onClose: "never", onInterrupt: "nothing" } },
    );

    expect(reported).toStrictEqual([
      `Session ${seen}: The Harness sent a piece of text when no turn ran; it was dropped.`,
    ]);
  });
});

describe("an interrupt of an earlier stop", () => {
  it("fails while a later stop waits: a failure item, and the later stop goes on", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(
      async ({ client, sessionId, standIn }) => {
        standIn.failNext("interrupt", "later");

        const process = (): ReturnType<StandIn["last"]> => standIn.last(sessionId);

        await stoppedOnce(client, sessionId, async () => {
          process().endTurn();

          const ready = await viewWhen(client, sessionId, showing("ready"));

          return ready.state;
        });

        const second = await stoppedOnce(client, sessionId, async () => {
          process().rejectInterrupts();

          const during = await viewWhen(client, sessionId, withAFailure);

          process().endTurn();

          return { failures: failuresOf(during), state: during.state };
        });

        await client.close();

        return second;
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      answer: "ok",
      seen: {
        failures: [
          "The interrupt of an earlier stop failed: injected failure 1 (interrupt, later)",
        ],
        state: "stopping",
      },
    });
  });
});
