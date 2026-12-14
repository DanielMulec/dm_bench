import { describe, expect, it } from "vitest";
import { failuresOf, hello, statusesOf } from "./views.ts";
import { valueOf, viewWhen } from "./steps.ts";
import { withSession, withTurn } from "./with-host.ts";
import type { SessionView } from "@dm-bench/contract";
import { turnEnded } from "./scenes.ts";

/* What a Harness reports that the Host did not ask for: a process that ends by itself, a request
   that comes when no turn runs and whose deny the Harness does not take, a withdrawal of one of
   several open requests; and a Harness that throws what is not an Error. */

const oneFailure = 1;

const withAFailure = (view: SessionView): boolean => failuresOf(view).length === oneFailure;

const freedWithAFailure = (view: SessionView): boolean =>
  withAFailure(view) && view.state === "ready";

const withdrawnOne = (view: SessionView): boolean => statusesOf(view).includes("withdrawn");

const twoRequests = 2;

const askedTwice = (view: SessionView): boolean => statusesOf(view).length === twoRequests;

// Asks for two permissions in one turn, and gives the id of the first.
const askTwice = (ask: (toolName: string) => string): string => {
  const first = ask("Write");

  ask("Bash");

  return first;
};

describe("a process that ends by itself while its turn runs, without an error", () => {
  it("frees the Session, and a failure item says that the process ended", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).end();

      const view = await viewWhen(client, sessionId, freedWithAFailure);

      await client.close();

      return { failures: failuresOf(view), state: view.state };
    });

    expect(seen).toStrictEqual({ failures: ["The Harness's process ended."], state: "ready" });
  });
});

describe("a request that comes when no turn runs, whose deny the Harness does not take", () => {
  it("is never shown, and a failure item says that the deny was not taken", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await turnEnded(session);
      standIn.failNext("answer", "result");
      standIn.last(sessionId).ask("Write");

      const view = await viewWhen(client, sessionId, withAFailure);

      await client.close();

      return { failures: failuresOf(view), requests: statusesOf(view) };
    });

    expect(seen).toStrictEqual({
      failures: ["The Harness did not take a deny: injected failure 1 (answer, result)"],
      requests: [],
    });
  });
});

describe("a withdrawal of one of two open requests", () => {
  it("withdraws that one, and the Session still waits for the other", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      const first = askTwice((toolName) => standIn.last(sessionId).ask(toolName));

      await viewWhen(client, sessionId, askedTwice);
      standIn.last(sessionId).withdraw(first);

      await viewWhen(client, sessionId, withdrawnOne);
      await client.settle();

      const view = valueOf(client.view(sessionId));

      await client.close();

      return { requests: statusesOf(view), state: view.state };
    });

    expect(seen).toStrictEqual({ requests: ["withdrawn", "open"], state: "waitingForAnswer" });
  });
});

describe.each([
  ["a text", "throwText", "injected failure 1 (open, throwText)"],
  ["something else", "throwOther", "Something that is not an Error was thrown."],
] as const)("a Harness that throws %s, not an Error", (_what, how, words) => {
  it("is a failure of its Session, in plain words", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      standIn.failNext("open", how);

      const sent = await client.request("sendPrompt", { prompt: hello, sessionId });
      const view = await viewWhen(client, sessionId, withAFailure);

      await client.close();

      return { failures: failuresOf(view), sent };
    });

    expect(seen).toStrictEqual({
      failures: [`The Harness could not start: ${words}`],
      sent: { failure: { code: "harnessUnavailable", message: words }, ok: false },
    });
  });
});
