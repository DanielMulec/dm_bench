import type { HostRun, InASession } from "./with-host.ts";
import type { JsonValue, SessionView } from "@dm-bench/contract";
import {
  askedWithItself,
  badAskId,
  badReports,
  endedWithAnObject,
} from "#test/stand-ins/bad-reports.ts";
import { codeOf, valueOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing, statusesOf } from "./views.ts";
import { stopping, turnEnded } from "./scenes.ts";
import type { AttachResult } from "#test/test-client/sessions.ts";
import type { BadReport } from "#test/stand-ins/bad-reports.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { isDeepStrictEqual } from "node:util";
import { withTurn } from "./with-host.ts";

/* What a Harness reports that does not fit what the seam promises: a permission request whose
   input JSON cannot hold or that has no tool's name, a piece whose text is no text, an end of a
   turn whose failure is no text, a report of no known kind. The Host takes none of them. Every
   Client, also one that attaches afterwards, can still read the Session; a failure item says what
   the Harness reported; a permission request whose id the Host can read is denied, so that the
   Harness does not wait for an answer; an end of a turn still ends the turn; and the next turn
   runs. The test Client reads every frame with the contract's reader, and its close fails when
   one was refused. */

// How long a Client that attaches afterwards waits for its snapshot.
const attachLimit = 1000;

const completeTexts = (view: SessionView): readonly string[] =>
  view.items.flatMap((item) => (item.type === "text" && item.complete ? [item.text] : []));

// The turn is over: the Session is ready and its text has this many complete items.
const turnsDone =
  (count: number) =>
  (view: SessionView): boolean =>
    view.state === "ready" && completeTexts(view).length === count;

const oneTurn = 1;

// How an attach ended: "ok", the code of its failure, or "late" when its snapshot did not come.
const attachedHow = (attached: AttachResult | "late"): string =>
  attached === "late" ? attached : codeOf(attached);

// The deny the Harness must get for a bad report, if any.
const deniesFor = (
  bad: BadReport,
): readonly { readonly askId: string; readonly decision: string }[] =>
  bad.denies ? [{ askId: badAskId, decision: "deny" }] : [];

const twoTurns = 2;

// The Harness answers, reports the bad report, and ends the turn unless the bad report ended it.
const turnWith = async (session: InASession, bad: BadReport): Promise<SessionView> => {
  const process = session.standIn.last(session.sessionId);

  process.piece("Before");
  process.report(bad.report());

  if (!bad.endsTurn) {
    process.endTurn();
  }

  const view = await viewWhen(session.client, session.sessionId, turnsDone(oneTurn));

  return view;
};

// A second turn, which the Harness answers and ends.
const nextTurn = async ({ client, sessionId, standIn }: InASession): Promise<string> => {
  const prompted = await client.request("sendPrompt", { prompt: hello, sessionId });

  standIn.last(sessionId).piece("Again");
  standIn.last(sessionId).endTurn();
  await viewWhen(client, sessionId, turnsDone(twoTurns));

  return codeOf(prompted);
};

describe.each(badReports)("$name, which a Harness reports in a turn", (bad) => {
  it("leaves the Session readable: a Client that attaches afterwards holds what the first holds, and the next turn runs", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, host, sessionId } = session;

      await turnWith(session, bad);

      const late = await connectTestClient(host.url);
      const attached = await within(attachLimit, late.attach(sessionId), "late" as const);
      const prompted = await nextTurn(session);

      await late.settle();

      const same = isDeepStrictEqual(late.view(sessionId), client.view(sessionId));

      await Promise.all([late.close(), client.close()]);

      return { attached: attachedHow(attached), prompted, same };
    });

    expect(seen).toStrictEqual({ attached: "ok", prompted: "ok", same: true });
  });

  it("is not taken: a failure item says what the Harness reported, the failure report has it, and a request with an id is denied", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withTurn(async (session) => {
      const view = await turnWith(session, bad);
      const { answers } = session.standIn.last(session.sessionId);

      await session.client.close();

      return { answers, failures: failuresOf(view), texts: completeTexts(view) };
    });

    expect(seen).toStrictEqual({
      answers: deniesFor(bad),
      failures: [bad.words],
      texts: ["Before"],
    });
    expect(reported.filter((line) => line.includes(bad.words))).toHaveLength(oneTurn);
  });
});

describe("an end of a turn that the Host cannot read, while a stop of that turn waits for it", () => {
  it("confirms the stop: the stopTurn answers ok, and a failure item says what the Harness reported", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        const { answer } = await stopping(session);

        session.standIn.last(session.sessionId).report(endedWithAnObject.report());

        const stopped = await answer;
        const view = await viewWhen(session.client, session.sessionId, showing("ready"));

        await session.client.close();

        return { failures: failuresOf(view), stopped: codeOf(stopped) };
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({ failures: [endedWithAnObject.words], stopped: "ok" });
  });
});

describe("a permission request that the Host cannot read, when no turn runs", () => {
  it("is denied, is never shown as a request, and a failure item says what the Harness reported", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      await turnEnded(session);

      const process = session.standIn.last(session.sessionId);

      process.report(askedWithItself.report());

      const view = await viewWhen(session.client, session.sessionId, (shown) =>
        failuresOf(shown).includes(askedWithItself.words),
      );

      await session.client.close();

      return { answers: process.answers, requests: statusesOf(view), state: view.state };
    });

    expect(seen).toStrictEqual({
      answers: [{ askId: badAskId, decision: "deny" }],
      requests: [],
      state: "ready",
    });
  });
});

// The bad reports that are pieces of text, which a Harness may send as the first of a turn.
const badPieces = badReports.filter(({ name }) => name.startsWith("a piece of text"));

/* The Harness reports the bad piece first, then two good ones, and ends the turn; gives the view
   that the Client holds once the turn is over. */
const badFirst = async (
  { client, sessionId, standIn }: InASession,
  bad: BadReport,
): Promise<SessionView> => {
  const process = standIn.last(sessionId);

  process.report(bad.report());
  process.piece("good one ");
  process.piece("good two");
  process.endTurn();

  const view = await viewWhen(client, sessionId, turnsDone(oneTurn));

  return view;
};

/* A bad piece as the first of a turn opens no text item: the turn's text is opened by the first
   piece the Host can read, and a Client that attaches afterwards gets exactly the good pieces. */
describe.each(badPieces)("$name, as the first piece of a turn", (bad) => {
  it("is not taken: a Client that attaches afterwards gets the turn's text without it, and a failure item", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const first = await badFirst(session, bad);
      const late = await connectTestClient(session.host.url);
      const attached = await within(attachLimit, late.attach(session.sessionId), "late" as const);
      const view = valueOf(late.view(session.sessionId));

      await Promise.all([late.close(), session.client.close()]);

      return {
        attached: attachedHow(attached),
        failures: failuresOf(view),
        same: isDeepStrictEqual(view, first),
        texts: completeTexts(view),
      };
    });

    expect(seen).toStrictEqual({
      attached: "ok",
      failures: [bad.words],
      same: true,
      texts: ["good one good two"],
    });
  });
});

// The inputs of the permission requests a Client holds for the Session.
const inputsHeld = (client: Readonly<TestClient>, sessionId: string): readonly JsonValue[] => {
  const view = client.view(sessionId);

  return view.ok
    ? view.value.items.flatMap((item) => (item.type === "permissionRequest" ? [item.input] : []))
    : [];
};

/* An input that the contract's check takes, but whose JSON text cannot be written: a toJSON that
   throws, hidden from the check, as a Harness module could pass it on. */
const unwritable = (): JsonValue =>
  Object.defineProperty([], "toJSON", {
    value: (): never => {
      throw new Error("no JSON to write");
    },
  });

/* The Harness asks for a permission with this input, and the test does `afterwards`; then the
   inputs the first Client holds, and those of a Client that attaches after it. */
const inputsAfter = async (
  input: JsonValue,
  afterwards: () => void,
): Promise<HostRun<Record<"first" | "late", readonly JsonValue[]>>> => {
  const run = await withTurn(async ({ client, host, sessionId, standIn }) => {
    standIn.last(sessionId).ask("Write", input);
    await viewWhen(client, sessionId, showing("waitingForAnswer"));
    afterwards();

    const late = await connectTestClient(host.url);

    await within(attachLimit, late.attach(sessionId), "late" as const);
    await late.settle();

    const held = { first: inputsHeld(client, sessionId), late: inputsHeld(late, sessionId) };

    await Promise.all([late.close(), client.close()]);

    return held;
  });

  return run;
};

const nothing = (): void => {
  // The test does nothing between the request and the late Client.
};

describe("a permission request whose input has a hidden toJSON that throws", () => {
  it("is shown as the Host checked it, also to a Client that attaches afterwards", async () => {
    expect.hasAssertions();

    const { reported, seen } = await inputsAfter(unwritable(), nothing);

    expect({ reported, seen }).toStrictEqual({ reported: [], seen: { first: [[]], late: [[]] } });
  });
});

describe("a permission request whose input the Harness changes after it reported it", () => {
  it("is shown as it was reported, also to a Client that attaches afterwards", async () => {
    expect.hasAssertions();

    const input = { changed: false };

    const { seen } = await inputsAfter(input, () => {
      input.changed = true;
    });

    expect(seen).toStrictEqual({ first: [{ changed: false }], late: [{ changed: false }] });
  });
});
