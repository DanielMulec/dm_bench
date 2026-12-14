import { describe, expect, it } from "vitest";
import { failuresOf, showing } from "./views.ts";
import { viewWhen, within } from "./steps.ts";
import type { InASession } from "./with-host.ts";
import type { RequestResult } from "#test/test-client/test-client.ts";
import { stopping } from "./scenes.ts";
import { withTurn } from "./with-host.ts";

/* A stop of a turn that the Harness ends in its own way while the stop waits: the turn ends with
   a failure, or the whole process ends by itself. The stop answers ok in both, for nothing runs
   any more, and the Client is shown what happened. */

// A process that does nothing when interrupted, so that the test ends the turn itself.
const unanswering = { behaviour: { onClose: "end", onInterrupt: "nothing" } } as const;

interface Ending {
  readonly failures: readonly string[];
  readonly state: string;
  readonly stopped: RequestResult<"stopTurn">;
}

// The Client stops the turn, the Harness ends it this way, and the Client sees the Session free.
const stoppedAndEnded = async (session: InASession, end: () => void): Promise<Ending> => {
  const { answer } = await stopping(session);

  end();

  const stopped = await answer;
  const view = await viewWhen(session.client, session.sessionId, showing("ready"));

  await session.client.close();

  return { failures: failuresOf(view), state: view.state, stopped };
};

describe("a stop of a turn, while the turn ends with a failure", () => {
  it("answers ok and shows the failure", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const ending = await stoppedAndEnded(session, () => {
        session.standIn.last(session.sessionId).endTurn("It broke while stopping.");
      });

      return ending;
    }, unanswering);

    expect(seen).toStrictEqual({
      failures: ["It broke while stopping."],
      state: "ready",
      stopped: { ok: true, value: {} },
    });
  });
});

describe("a stop of a turn, while the process ends by itself", () => {
  it("answers ok, for nothing runs any more, and a failure item says that the process ended", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const ending = await stoppedAndEnded(session, () => {
        session.standIn.last(session.sessionId).end();
      });

      return ending;
    }, unanswering);

    expect(seen).toStrictEqual({
      failures: ["The Harness's process ended."],
      state: "ready",
      stopped: { ok: true, value: {} },
    });
  });
});

// Far longer than the test waits for the answer, so that an answer within it does not come from the limit.
const longTurnStop = 5000;

const answerLimit = 1000;

// Stops the turn with an interrupt that fails in this way and with these words, and gives the answer.
const stopWithFailedInterrupt = async (
  how: "reject" | "result",
  words: string,
): Promise<RequestResult<"stopTurn"> | "late"> => {
  const { seen } = await withTurn(
    async ({ client, sessionId, standIn }) => {
      standIn.failNext("interrupt", how, words);

      const stopped = await within(
        answerLimit,
        client.request("stopTurn", { sessionId }),
        "late" as const,
      );

      await client.close();

      return stopped;
    },
    { limits: { turnStop: longTurnStop } },
  );

  return seen;
};

describe("a stop of a turn whose interrupt fails without words", () => {
  it.each(["result", "reject"] as const)(
    "(%s) answers stopNotConfirmed at once, with words that say so",
    async (how) => {
      expect.hasAssertions();

      const reason = "The Harness did not take the stop: The Harness gave no reason.";

      await expect(stopWithFailedInterrupt(how, "")).resolves.toStrictEqual({
        failure: { code: "stopNotConfirmed", message: reason },
        ok: false,
      });
    },
  );
});

describe("a stop of a turn whose interrupt fails with the words a working interrupt would have", () => {
  it.each(["result", "reject"] as const)(
    "(%s) still answers stopNotConfirmed at once: the words of a failure never make it a success",
    async (how) => {
      expect.hasAssertions();

      await expect(stopWithFailedInterrupt(how, "worked")).resolves.toStrictEqual({
        failure: { code: "stopNotConfirmed", message: "The Harness did not take the stop: worked" },
        ok: false,
      });
    },
  );
});
