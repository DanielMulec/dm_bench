import type { Decision, Happening } from "@dm-bench/host";
import type { InASession, SessionOptions } from "./with-host.ts";
import { codeOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing, statusesOf } from "./views.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import { withTurn } from "./with-host.ts";

/* A Harness that asks again under an id the Host denied in this turn as asked twice. The Host gave
   one deny for that id, and the Harness cannot tell which of its asks it answered: so the id stays
   denied until the turn ends. Every later ask under it in the turn is denied at once and opens no
   request, so that no allow follows that deny in the turn; a failure item says so, so that the
   user sees that this ask too was denied. A new turn may use the id again. */

const askOf = (askId: string, path: string): Happening => ({
  askId,
  input: { path },
  toolName: "Write",
  type: "asked",
});

const twice =
  "The Harness asked twice with the id ask-1 while its first request was open; the Host denied both.";

const again =
  "The Harness asked again with the id ask-1, which the Host had denied in this turn as asked twice; the Host denied this ask too.";

const two = 2;

/* What the test saw: the codes of the answers to the Client's allows, what the Harness got, and
   the view before the allows. */
interface Seen {
  readonly answers: readonly { readonly askId: string; readonly decision: Decision }[];
  readonly codesOfTheAllows: readonly string[];
  readonly failures: readonly string[];
  readonly state: string;
  readonly statuses: readonly string[];
}

// Runs a scene in a turn, then lets a Client allow each of these requests, and gives what it saw.
const allowAfter = async (
  scene: (session: InASession) => Promise<void>,
  requestIds: readonly string[],
  options?: SessionOptions,
): Promise<Seen> => {
  const { seen } = await withTurn(async (session) => {
    const { client, sessionId, standIn } = session;

    await scene(session);

    const view = await viewWhen(client, sessionId, () => true);

    // The allows are sent in this order on one connection, and the Host takes them in that order.
    const codesOfTheAllows = await Promise.all(
      requestIds.map(async (requestId) =>
        codeOf(
          await client.request("answerPermission", {
            answer: { decision: "allow" },
            requestId,
            sessionId,
          }),
        ),
      ),
    );

    await client.settle();
    await client.close();

    return {
      answers: [...standIn.last(sessionId).answers],
      codesOfTheAllows,
      failures: failuresOf(view),
      state: view.state,
      statuses: statusesOf(view),
    };
  }, options);

  return seen;
};

// The process asks under ask-1 once for each path, all at once.
const asksUnderAsk1 = (process: Readonly<StandInProcess>, paths: readonly string[]): void => {
  for (const path of paths) {
    process.report(askOf("ask-1", path));
  }
};

// Three asks under one id wait together: the Host reads them one after the other.
const threeTogether = async ({ client, sessionId, standIn }: InASession): Promise<void> => {
  asksUnderAsk1(standIn.last(sessionId), ["first.txt", "second.txt", "third.txt"]);
  await viewWhen(client, sessionId, (view) => failuresOf(view).includes(again));
};

// Another request stays open while the Harness asks under ask-1 three times.
const besideAnother = async ({ client, sessionId, standIn }: InASession): Promise<void> => {
  const process = standIn.last(sessionId);

  process.report(askOf("ask-1", "first.txt"));
  process.report(askOf("ask-2", "other.txt"));
  await viewWhen(client, sessionId, (view) => statusesOf(view).length === two);
  process.report(askOf("ask-1", "second.txt"));
  await viewWhen(client, sessionId, (view) => failuresOf(view).includes(twice));
  process.report(askOf("ask-1", "third.txt"));
  await viewWhen(client, sessionId, (view) => failuresOf(view).includes(again));
};

// The Harness asks twice under ask-1, ends the turn, and asks under ask-1 in the next turn.
const inTheNextTurn = async ({ client, sessionId, standIn }: InASession): Promise<void> => {
  const process = standIn.last(sessionId);

  asksUnderAsk1(process, ["first.txt", "second.txt"]);
  await viewWhen(client, sessionId, (view) => failuresOf(view).includes(twice));
  process.endTurn();
  await viewWhen(client, sessionId, showing("ready"));
  await client.request("sendPrompt", { prompt: hello, sessionId });
  process.report(askOf("ask-1", "next-turn.txt"));
  await viewWhen(client, sessionId, showing("waitingForAnswer"));
};

const deniedAsk1 = { askId: "ask-1", decision: "deny" } as const;

describe("an ask under an id the Host denied in this turn as asked twice", () => {
  it("is denied at once when the three asks wait together, and no request is left to allow", async () => {
    expect.hasAssertions();
    await expect(allowAfter(threeTogether, ["request-1", "request-2"])).resolves.toStrictEqual({
      answers: [deniedAsk1, deniedAsk1],
      codesOfTheAllows: ["requestNotOpen", "requestNotOpen"],
      failures: [twice, again],
      state: "running",
      statuses: ["denied"],
    });
  });

  it("is denied at once also while another request is open, which stays open", async () => {
    expect.hasAssertions();
    await expect(allowAfter(besideAnother, ["request-1", "request-2"])).resolves.toStrictEqual({
      answers: [deniedAsk1, deniedAsk1, { askId: "ask-2", decision: "allow" }],
      codesOfTheAllows: ["requestNotOpen", "ok"],
      failures: [twice, again],
      state: "waitingForAnswer",
      statuses: ["denied", "open"],
    });
  });

  it("opens a request again in the next turn", async () => {
    expect.hasAssertions();
    await expect(allowAfter(inTheNextTurn, ["request-2"])).resolves.toStrictEqual({
      answers: [deniedAsk1, { askId: "ask-1", decision: "allow" }],
      codesOfTheAllows: ["ok"],
      failures: [twice],
      state: "waitingForAnswer",
      statuses: ["denied", "open"],
    });
  });
});
