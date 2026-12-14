import { closesAndNamed, leftWithProcess, notConfirmed } from "./scenes.ts";
import { codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, statusesOf } from "./views.ts";
import type { InASession } from "./with-host.ts";
import type { SessionView } from "@dm-bench/contract";
import { withTurn } from "./with-host.ts";

/* A Session whose stop is not confirmed (ADR 0012): it shows "stop not confirmed" and takes no
   prompt. After an interrupt that was not confirmed, the process may still run the turn: what it
   reports of the turn is still shown, and a permission request it asks for is denied at once and
   never shown. After a close that was not confirmed, a further stop asks the Harness to close
   the process once more, and so does the Host's own stop, whose report names the Session. */

const none = 0;

// A process that neither ends its turn when interrupted nor ends when closed.
const unanswering = { behaviour: { onClose: "never", onInterrupt: "nothing" } } as const;

const textsOf = (view: SessionView): readonly string[] =>
  view.items.flatMap((item) => (item.type === "text" ? [`${item.text} ${item.complete}`] : []));

// A turn runs, the Client stops it, and the stop is not confirmed; then a second stop closes the process, which is not confirmed either.
const closeNotConfirmed = async (session: InASession): Promise<void> => {
  await notConfirmed(session);
  await notConfirmed(session);
};

describe("a Session whose interrupt was not confirmed", () => {
  it("refuses a prompt with sessionBusy, and does not hand it to the Harness", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await notConfirmed(session);

      const prompted = await client.request("sendPrompt", { prompt: hello, sessionId });

      await client.close();

      return { prompted: codeOf(prompted), prompts: standIn.last(sessionId).prompts.length };
    }, unanswering);

    expect(seen).toStrictEqual({ prompted: "sessionBusy", prompts: 1 });
  });

  it("denies a permission request at once and never shows it, and shows the turn's text as it comes", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await notConfirmed(session);

      const process = standIn.last(sessionId);
      const askId = process.ask("Write", { late: true });

      process.piece("still working");

      const view = await viewWhen(client, sessionId, (shown) => textsOf(shown).length > none);

      await client.close();

      return {
        answers: process.answers,
        askId,
        requests: statusesOf(view),
        state: view.state,
        texts: textsOf(view),
      };
    }, unanswering);

    expect(seen).toStrictEqual({
      answers: [{ askId: seen.askId, decision: "deny" }],
      askId: "ask-1",
      requests: [],
      state: "stopNotConfirmed",
      texts: ["still working false"],
    });
  });
});

describe("a Session whose close was not confirmed", () => {
  it("asks the Harness to close the process once more at a further stopTurn, which is not confirmed either", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await closeNotConfirmed(session);

      const before = standIn.last(sessionId).closes;
      const { stopped } = await notConfirmed(session);

      await client.close();

      return { after: standIn.last(sessionId).closes, before, stopped: codeOf(stopped) };
    }, unanswering);

    expect(seen).toStrictEqual({ after: 2, before: 1, stopped: "stopNotConfirmed" });
  });

  it("refuses a prompt with sessionBusy, and does not hand it to the Harness", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await closeNotConfirmed(session);

      const prompted = await client.request("sendPrompt", { prompt: hello, sessionId });
      const view = valueOf(client.view(sessionId));

      await client.close();

      return {
        failures: failuresOf(view).length,
        processes: standIn.processes.length,
        prompted: codeOf(prompted),
        prompts: standIn.last(sessionId).prompts.length,
      };
    }, unanswering);

    expect(seen).toStrictEqual({ failures: 2, processes: 1, prompted: "sessionBusy", prompts: 1 });
  });

  it("is closed once more by the Host's stop, whose report names it", async () => {
    expect.hasAssertions();

    const run = await withTurn(async (session) => {
      await closeNotConfirmed(session);

      const left = await leftWithProcess(session);

      return left;
    }, unanswering);

    expect(closesAndNamed(run)).toStrictEqual({ closes: 2, named: [run.seen.sessionId] });
  });
});
