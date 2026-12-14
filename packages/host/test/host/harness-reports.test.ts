import { codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, statusesOf, withAFailure } from "./views.ts";
import { withSession, withTurn } from "./with-host.ts";
import type { HowItFails } from "#test/stand-ins/failures.ts";
import type { RequestResult } from "#test/test-client/test-client.ts";
import type { SessionView } from "@dm-bench/contract";
import { largestFailureMessageLength } from "@dm-bench/contract";
import { turnEnded } from "./scenes.ts";

/* What a Harness reports that the Host did not ask for: a process that ends by itself, a request
   that comes when no turn runs and whose deny the Harness does not take, a withdrawal of one of
   several open requests; and a Harness that throws what is not an Error, described by its JSON
   text when it has one, cut to the length of a failure's words. */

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

describe("a turn that ends with a failure without words", () => {
  it("puts a failure item that says so, which a Client can read", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).endTurn("");

      const view = await viewWhen(client, sessionId, freedWithAFailure);

      await client.close();

      return failuresOf(view);
    });

    expect(seen).toStrictEqual(["The Harness reported a failure without words."]);
  });
});

describe("a process that ends by itself while a permission request is open", () => {
  it("withdraws the request, completes the turn's text, and frees the Session with a failure item", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      const process = standIn.last(sessionId);

      process.piece("Half");
      process.ask("Write");
      await viewWhen(client, sessionId, (view) => view.state === "waitingForAnswer");

      process.end();

      const view = await viewWhen(client, sessionId, freedWithAFailure);

      const answered = await client.request("answerPermission", {
        answer: { decision: "allow" },
        requestId: "request-1",
        sessionId,
      });

      await client.close();

      return { answered: codeOf(answered), answers: process.answers.length, items: view.items };
    });

    expect(seen).toMatchObject({
      answered: "requestNotOpen",
      answers: 0,
      items: [
        { type: "prompt" },
        { complete: true, text: "Half", type: "text" },
        { status: "withdrawn", type: "permissionRequest" },
        { message: "The Harness's process ended.", type: "failure" },
      ],
    });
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

const notAnError = "Something that is not an Error was thrown.";

const undescribable = "Something was thrown that cannot be described.";

// What a Session shows and answers when the Harness throws as planned on opening a process.
const openThrowing = async (
  how: HowItFails,
): Promise<{
  readonly failures: readonly string[];
  readonly sent: RequestResult<"sendPrompt">;
}> => {
  const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
    standIn.failNext("open", how);

    const sent = await client.request("sendPrompt", { prompt: hello, sessionId });
    const view = await viewWhen(client, sessionId, withAFailure);

    await client.close();

    return { failures: failuresOf(view), sent };
  });

  return seen;
};

describe.each([
  ["a text, not an Error", "throwText", "injected failure 1 (open, throwText)"],
  [
    "an object with words, not an Error",
    "throwOther",
    'Something that is not an Error was thrown: {"message":"injected failure 1 (open, throwOther)"}',
  ],
  ["a value that holds itself, not an Error", "throwCircular", notAnError],
  ["a value that has no JSON text, not an Error", "throwNothing", notAnError],
  ["an Error whose message throws when it is read", "throwUndescribable", undescribable],
  ["a revoked Proxy, which throws at every look", "throwRevoked", undescribable],
  [
    "an Error whose message is not text",
    "throwMessageNotText",
    'An error named TypeError was thrown whose message is not text: {"words":"injected failure 1 (open, throwMessageNotText)"}',
  ],
  [
    "an Error whose message is not text and whose name throws when it is read",
    "throwNamelessNotText",
    'An error was thrown whose message is not text: {"words":"injected failure 1 (open, throwNamelessNotText)"}',
  ],
] as const)("a Harness that throws %s", (_what, how, words) => {
  it("is a failure of its Session, in plain words", async () => {
    expect.hasAssertions();

    await expect(openThrowing(how)).resolves.toStrictEqual({
      failures: [`The Harness could not start: ${words}`],
      sent: { failure: { code: "harnessUnavailable", message: words }, ok: false },
    });
  });
});

const itemPrefix = "The Harness could not start: ";

describe("a Harness that throws a value whose text is longer than a failure's words may be", () => {
  it("is a failure of its Session, in words cut to that length", async () => {
    expect.hasAssertions();

    const { failures } = await openThrowing("throwLong");

    expect(failures).toStrictEqual([
      expect.stringMatching(
        /^The Harness could not start: Something that is not an Error was thrown: \{"message":"injected failure 1 \(open, throwLong\)x+$/u,
      ),
    ]);
    expect(failures.map(({ length }) => length)).toStrictEqual([
      itemPrefix.length + largestFailureMessageLength,
    ]);
  });
});
