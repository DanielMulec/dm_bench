import { attachedClient, codeOf, valueOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, textLengthOf } from "./views.ts";
import { withHost, withTurn } from "./with-host.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import { numberPiece } from "#test/stand-ins/bad-reports.ts";
import { setTimeout as sleep } from "node:timers/promises";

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

// Time for a step the Host may still take after its stop, and a while after that to watch.
const aMoment = 10;

const aWhile = 100;

/* Stops the Host, and watches the process's output for a while after one more step the Host may
   still take: whether the Host told it that it reads no more, and how much it took meanwhile. */
const afterTheStop = async (
  host: RunningHost,
  process: Readonly<StandInProcess>,
): Promise<{ readonly givenUp: boolean; readonly takenSince: number }> => {
  await host.stop();
  await sleep(aMoment);

  const takenAfterTheStop = process.taken;

  await sleep(aWhile);

  return { givenUp: process.givenUp, takenSince: process.taken - takenAfterTheStop };
};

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

// A Harness whose processes flood and do not end when the Host closes them.
const neverEnding = (): StandIn => new StandIn({ onClose: "never", onInterrupt: "nothing" });

/* A Client starts a turn whose process floods, and sees the flood, so that the Host is reading it
   when the test goes on; gives the process and its Session. */
const flooding = async (
  host: RunningHost,
  standIn: Readonly<StandIn>,
): Promise<{ readonly process: Readonly<StandInProcess>; readonly sessionId: string }> => {
  const { client, sessionId } = await attachedClient(host.url);

  await client.request("sendPrompt", { prompt: hello, sessionId });

  const process = standIn.last(sessionId);

  process.flood(piece);
  await viewWhen(client, sessionId, (view) => textLengthOf(view) > none);

  return { process, sessionId };
};

describe("a Harness whose output never runs dry", () => {
  it("is read no more once the Host has stopped: its output is told so, and nothing more is taken", async () => {
    expect.hasAssertions();

    const standIn = neverEnding();

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { process } = await flooding(host, standIn);

      try {
        const seenAfterTheStop = await afterTheStop(host, process);

        return seenAfterTheStop;
      } finally {
        process.end();
      }
    });

    expect(seen).toStrictEqual({ givenUp: true, takenSince: 0 });
  });

  it("cannot keep the Host from stopping within its limits", async () => {
    expect.hasAssertions();

    const standIn = neverEnding();

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { sessionId } = await flooding(host, standIn);
      const stopped = await within(stopLimit, host.stop(), "late" as const);

      return { sessionId, stopped };
    });

    expect(seen.stopped).toMatchObject({
      sessions: { ended: [], notConfirmed: [{ sessionId: seen.sessionId }] },
    });
  });
});

describe("a Harness whose output floods the Host with reports it cannot read", () => {
  it("lets the Host answer a Client's request while it floods, and stop within its limits", async () => {
    expect.hasAssertions();

    const standIn = neverEnding();

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { client, sessionId } = await attachedClient(host.url);

      await client.request("sendPrompt", { prompt: hello, sessionId });

      standIn.last(sessionId).floodWith(numberPiece.report());
      await viewWhen(client, sessionId, (view) => failuresOf(view).length > none);

      const added = await client.request("addProject", { path: "/tmp/another-project" });
      const stopped = await within(stopLimit, host.stop(), "late" as const);

      return { added: codeOf(added), sessionId, stopped };
    });

    expect(seen).toMatchObject({
      added: "ok",
      stopped: { sessions: { ended: [], notConfirmed: [{ sessionId: seen.sessionId }] } },
    });
  });
});
