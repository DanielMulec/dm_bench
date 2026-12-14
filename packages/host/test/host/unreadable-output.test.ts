import { closesAndNamed, leftWithProcess } from "./scenes.ts";
import { codeOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing } from "./views.ts";
import type { InASession } from "./with-host.ts";
import type { RequestResult } from "#test/test-client/test-client.ts";
import { withSession } from "./with-host.ts";

/* A Harness whose process opens but whose output cannot be read: its `happenings` throw, or the
   iterator they give does. The output is the one way the Host learns that a process ended
   (ADR 0012), so it can never learn that this one did. The prompt is answered as when the
   Harness cannot start; the Host asks the Harness to close the process, and holds it as a
   process whose close is not confirmed: the Session says that it cannot go on, a stopTurn and
   the Host's stop ask for the close again, and the stop's report names the Session. */

const looks = ["happenings", "iterate"] as const;

const cannotGoOn =
  "The Host asked the Harness to close its process, but cannot read its output, so it cannot learn whether the process ended: it may still be running. This Session cannot go on; start a new Session.";

// How long a test waits for an answer the Host must give at once.
const answerLimit = 1000;

// The Client prompts, and the output of the process that opens for it cannot be read.
const unreadPrompt = async (
  { client, sessionId, standIn }: InASession,
  look: (typeof looks)[number],
): Promise<string> => {
  standIn.failNext(look, "throw");

  const sent = await within(
    answerLimit,
    client.request("sendPrompt", { prompt: hello, sessionId }),
    "late" as const,
  );

  await viewWhen(client, sessionId, showing("stopNotConfirmed"));

  return sent === "late" ? sent : JSON.stringify(sent);
};

describe.each(looks)("a process whose output cannot be read (%s throws)", (look) => {
  const message = `injected failure 1 (${look}, throw)`;

  it("answers the prompt harnessUnavailable, asks the Harness to close the process, and says that the Session cannot go on", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async (session) => {
      const { client, sessionId, standIn } = session;

      const sent = await unreadPrompt(session, look);
      const next = await client.request("sendPrompt", { prompt: hello, sessionId });
      const view = await viewWhen(client, sessionId, showing("stopNotConfirmed"));

      await client.close();

      return {
        closes: standIn.last(sessionId).closes,
        failures: failuresOf(view),
        next: codeOf(next),
        processes: standIn.processes.length,
        sent,
      };
    });

    expect(seen).toStrictEqual({
      closes: 1,
      failures: [`The Harness's output could not be read: ${message}`, cannotGoOn],
      next: "sessionBusy",
      processes: 1,
      sent: JSON.stringify({ failure: { code: "harnessUnavailable", message }, ok: false }),
    });
  });
});

describe("a process whose output cannot be read and which does not take the close", () => {
  it("says so in the Session's failure item", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async (session) => {
      const { client, sessionId, standIn } = session;

      standIn.failNext("close", "result");
      await unreadPrompt(session, "happenings");

      const view = await viewWhen(client, sessionId, showing("stopNotConfirmed"));

      await client.close();

      return failuresOf(view);
    });

    expect(seen).toStrictEqual([
      "The Harness's output could not be read: injected failure 1 (happenings, throw)",
      "The Harness did not take the close: injected failure 2 (close, result). It may still be running, and the Host cannot read its output, so it cannot learn whether the process ended. This Session cannot go on; start a new Session.",
    ]);
  });
});

describe("a Session whose process's output cannot be read", () => {
  it("asks for the close again at a stopTurn, which is not confirmed", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async (session) => {
      const { client, sessionId, standIn } = session;

      await unreadPrompt(session, "iterate");

      const stopped = await client.request("stopTurn", { sessionId });

      await client.close();

      return { closes: standIn.last(sessionId).closes, stopped: codeOf(stopped) };
    });

    expect(seen).toStrictEqual({ closes: 2, stopped: "stopNotConfirmed" });
  });

  it("is named in the report of the Host's stop, which asks for the close again", async () => {
    expect.hasAssertions();

    const run = await withSession(async (session) => {
      await unreadPrompt(session, "happenings");

      const left = await leftWithProcess(session);

      return left;
    });

    expect(closesAndNamed(run)).toStrictEqual({ closes: 2, named: [run.seen.sessionId] });
  });
});

// The code of an answer, or "late" when it did not come.
const codeOrLate = (sent: RequestResult<"sendPrompt"> | "late"): string =>
  sent === "late" ? sent : codeOf(sent);

describe("a process whose output gives something that is no iterator", () => {
  it("is held as a process whose output cannot be read, and named in the report of the Host's stop", async () => {
    expect.hasAssertions();

    const run = await withSession(async (session) => {
      const { client, sessionId, standIn } = session;

      standIn.failNext("iterate", "result");

      const sent = await within(
        answerLimit,
        client.request("sendPrompt", { prompt: hello, sessionId }),
        "late" as const,
      );

      const view = await viewWhen(client, sessionId, showing("stopNotConfirmed"));
      const left = await leftWithProcess(session);

      return { ...left, failures: failuresOf(view), sent: codeOrLate(sent) };
    });

    expect({
      ...closesAndNamed(run),
      failures: run.seen.failures,
      sent: run.seen.sent,
    }).toStrictEqual({
      closes: 2,
      failures: [
        "The Harness's output could not be read: Something that is not a result was given back.",
        cannotGoOn,
      ],
      named: [run.seen.sessionId],
      sent: "harnessUnavailable",
    });
  });
});
