import { askedFor, notConfirmed, promptTwice } from "./scenes.ts";
import { codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing, statusesOf } from "./views.ts";
import { withSession, withTurn } from "./with-host.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { largestFailureMessageLength } from "@dm-bench/contract";

/* A Harness that fails at every call the Host makes to it: by a throw although its types say it
   returns a result, or by a failed result. Each failure is a failure of its Session, shown as a
   failure item and in the response of the request it belongs to, never a failure of the Host. */

const ways = ["throw", "result"] as const;

const lastIndex = -1;

// Starts a turn in which the Harness asks for a permission, and waits until the Client sees it.
const askedInATurn = async (
  client: TestClient,
  sessionId: string,
  ask: () => string,
): Promise<void> => {
  await client.request("sendPrompt", { prompt: hello, sessionId });
  ask();
  await viewWhen(client, sessionId, showing("waitingForAnswer"));
};

describe.each(ways)("a Harness whose open fails by a %s", (how) => {
  it("to open a process: the prompt is answered harnessUnavailable, and the Session stays as it was", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withSession(async (session) => {
      session.standIn.failNext("open", how);

      const { next, sent, view } = await promptTwice(session);

      return { failures: failuresOf(view), next: codeOf(next), sent, state: view.state };
    });

    const message = `injected failure 1 (open, ${how})`;

    expect({ reported, seen }).toStrictEqual({
      reported: [],
      seen: {
        failures: [`The Harness could not start: ${message}`],
        next: "ok",
        sent: { failure: { code: "harnessUnavailable", message }, ok: false },
        state: "ready",
      },
    });
  });
});

// A value whose description itself throws: describing a failure never fails.
const undescribable = "Something was thrown that cannot be described.";

// The words the Host gives for a failure injected into the first call, as each way fails.
const wordsOfTheFirst = (call: string, how: string): string =>
  how === "throwUndescribable" || how === "throwRevoked"
    ? undescribable
    : `injected failure 1 (${call}, ${how})`;

describe.each([...ways, "throwUndescribable", "throwRevoked"] as const)(
  "a Harness whose send fails by a %s",
  (how) => {
    it("to take a prompt: harnessUnavailable, and the open process takes the next one", async () => {
      expect.hasAssertions();

      const { seen } = await withSession(async (session) => {
        session.standIn.failNext("send", how);

        const { next, sent, view } = await promptTwice(session);

        return {
          failures: failuresOf(view),
          next: codeOf(next),
          processes: session.standIn.processes.length,
          sent,
        };
      });

      const words = wordsOfTheFirst("send", how);

      expect(seen).toStrictEqual({
        failures: [`The Harness did not take the prompt: ${words}`],
        next: "ok",
        processes: 1,
        sent: { failure: { code: "harnessUnavailable", message: words }, ok: false },
      });
    });
  },
);

describe.each(ways)("a Harness whose answer fails by a %s", (how) => {
  it("to take an answer: harnessUnavailable, and the request stays open to be answered again", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      await askedInATurn(client, sessionId, () => standIn.last(sessionId).ask("Write"));
      standIn.failNext("answer", how);

      const answer = {
        answer: { decision: "allow" },
        requestId: "request-1",
        sessionId,
      } as const;

      const answered = await client.request("answerPermission", answer);

      await client.settle();

      const view = valueOf(client.view(sessionId));
      const again = await client.request("answerPermission", answer);

      await client.close();

      return {
        again: codeOf(again),
        answered: codeOf(answered),
        failures: failuresOf(view),
        state: view.state,
        statuses: statusesOf(view),
      };
    });

    expect(seen).toStrictEqual({
      again: "ok",
      answered: "harnessUnavailable",
      failures: [`The Harness did not take the answer: injected failure 1 (answer, ${how})`],
      state: "waitingForAnswer",
      statuses: ["open"],
    });
  });
});

describe.each(ways)("a Harness whose deny fails by a %s", (how) => {
  it("to take a deny when a stop withdraws a request: a failure item, and the stop goes on", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await askedFor(session);
      standIn.failNext("answer", how);

      const stopped = await client.request("stopTurn", { sessionId });
      const view = await viewWhen(client, sessionId, showing("ready"));

      await client.close();

      return { failures: failuresOf(view), statuses: statusesOf(view), stopped: codeOf(stopped) };
    });

    expect(seen).toStrictEqual({
      failures: [`The Harness did not take a deny: injected failure 1 (answer, ${how})`],
      statuses: ["withdrawn"],
      stopped: "ok",
    });
  });
});

describe.each(ways)("a Harness whose close fails by a %s", (how) => {
  it("to close a process: the stop is not confirmed at once, with the reason", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        const { client, sessionId, standIn } = session;

        await client.request("stopTurn", { sessionId });
        standIn.failNext("close", how);

        const { stopped, view } = await notConfirmed(session);

        await client.close();

        return { last: failuresOf(view).at(lastIndex), stopped };
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    const reason = `The Harness did not take the close: injected failure 1 (close, ${how})`;

    expect(seen).toStrictEqual({
      last: reason,
      stopped: { failure: { code: "stopNotConfirmed", message: reason }, ok: false },
    });
  });
});

describe("an interrupt that rejects", () => {
  it("is a stop that is not confirmed, with the reason", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.failNext("interrupt", "reject");

      const stopped = await client.request("stopTurn", { sessionId });

      await client.close();

      return stopped;
    });

    expect(seen).toStrictEqual({
      failure: {
        code: "stopNotConfirmed",
        message: "The Harness did not take the stop: injected failure 1 (interrupt, reject)",
      },
      ok: false,
    });
  });
});

describe("an interrupt that never settles", () => {
  it("is a stop that is not confirmed when its limit passes, and the Host's stop names it as unsettled", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.failNext("interrupt", "hang");

      const stop = await client.request("stopTurn", { sessionId });

      await client.close();

      return { sessionId, stop: codeOf(stop) };
    });

    expect({ stop: seen.stop, unsettled: stopped.unsettled }).toStrictEqual({
      stop: "stopNotConfirmed",
      unsettled: [`the interrupt of Session ${seen.sessionId}`],
    });
  });
});

describe("the words of a Harness's failure in a response", () => {
  it("reach the Client cut to the longest a failure's words may be, and words of that length whole", async () => {
    expect.hasAssertions();

    const atTheLimit = "y".repeat(largestFailureMessageLength);
    const longest = "z".repeat(largestFailureMessageLength);

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      standIn.failNext("send", "result", atTheLimit);
      standIn.failNext("send", "result", `${longest} and more`);

      const whole = await client.request("sendPrompt", { prompt: hello, sessionId });
      const cut = await client.request("sendPrompt", { prompt: hello, sessionId });

      return { cut, whole };
    });

    expect(seen).toStrictEqual({
      cut: { failure: { code: "harnessUnavailable", message: longest }, ok: false },
      whole: { failure: { code: "harnessUnavailable", message: atTheLimit }, ok: false },
    });
  });
});

describe.each(["throwUndescribable", "throwRevoked"] as const)(
  "an interrupt that rejects with a value whose description throws (%s)",
  (how) => {
    it("is a stop that is not confirmed, with words that say so", async () => {
      expect.hasAssertions();

      const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
        standIn.failNext("interrupt", how);

        const stopped = await client.request("stopTurn", { sessionId });

        await client.close();

        return stopped;
      });

      const reason = `The Harness did not take the stop: ${undescribable}`;

      expect(seen).toStrictEqual({
        failure: { code: "stopNotConfirmed", message: reason },
        ok: false,
      });
    });
  },
);
