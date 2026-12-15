import { describe, expect, it } from "vitest";
import type { Happening } from "@dm-bench/host";
import { StandIn } from "./stand-in-harness.ts";
import type { StandInProcess } from "./stand-in-process.ts";
import { hello } from "#test/host/views.ts";

/* What the stand-in itself records, for the stress test: whether an ask came when its process ran
   no turn or a stop of the turn had begun, the decisions the Host should never have given, and
   whether the output of a process is ending. */

const place = { projectPath: "/tmp/a-project", sessionId: "session-1" };

// The Host's calls and the process's asks, in the order the test names them.
const askAroundTwoTurns = async (process: Readonly<StandInProcess>): Promise<void> => {
  process.ask("Write", { asked: "before the turn" });
  process.send(hello);
  process.ask("Write", { asked: "in the turn" });
  await process.interrupt();
  process.ask("Write", { asked: "after the interrupt" });
  process.endTurn();
  process.send(hello);
  process.ask("Write", { asked: "in the next turn" });
  process.close();
  process.ask("Write", { asked: "after the close" });
};

describe("the stand-in's asks", () => {
  it("are late when the process runs no turn, or after the Host began to stop the turn", async () => {
    expect.hasAssertions();

    const standIn = new StandIn({ onClose: "never", onInterrupt: "nothing" });

    standIn.open(place);

    const process = standIn.last(place.sessionId);

    await askAroundTwoTurns(process);

    expect(process.asks.map(({ input, late }) => [input, late])).toStrictEqual([
      [{ asked: "before the turn" }, true],
      [{ asked: "in the turn" }, false],
      [{ asked: "after the interrupt" }, true],
      [{ asked: "in the next turn" }, false],
      [{ asked: "after the close" }, true],
    ]);
  });
});

/* The test plays the Host: it reads what the process reports, one item for each `read`, and
   answers the asks under ask-1. Each step is an ask, an ask under the newest id (`askAgain`), a
   read, an answer, or the end of the turn. A read is done when it is called: the stand-in hands
   over what waits before its first await. */
type HostStep = "allow" | "ask" | "askAgain" | "deny" | "endTurn" | "read";

type Read = IteratorResult<Happening, "ended">;

// One step of the Host or the process; a read gives what the Host read.
const take = (
  process: Readonly<StandInProcess>,
  read: () => Promise<Read>,
  step: HostStep,
): readonly Promise<Read>[] => {
  if (step === "read") {
    return [read()];
  }

  if (step === "ask" || step === "askAgain") {
    process.ask("Write", {}, step === "askAgain");
  } else if (step === "endTurn") {
    process.endTurn();
  } else {
    process.answer("ask-1", step);
  }

  return [];
};

const playTheHost = async (steps: readonly HostStep[]): Promise<Readonly<StandInProcess>> => {
  const standIn = new StandIn();

  standIn.open(place);

  const process = standIn.last(place.sessionId);
  const output = process.happenings[Symbol.asyncIterator]();

  const read = async (): Promise<Read> => {
    const next = await output.next();

    return next;
  };

  process.send(hello);
  await Promise.all(steps.flatMap((step) => take(process, read, step)));

  return process;
};

describe("the stand-in's decisions the Host should never have given", () => {
  it("name an allow in the turn in which one deny answered two read asks under its id", async () => {
    expect.hasAssertions();

    const process = await playTheHost([
      "ask",
      "read",
      "askAgain",
      "read",
      "deny",
      "askAgain",
      "read",
      "allow",
    ]);

    expect(process.wrongDecisions).toStrictEqual({
      allowedAfterDeniedTogether: ["ask-1"],
      answeredBothWays: [],
    });
  });

  it("name none for an allow after a deny that answered one read ask, or in the next turn", async () => {
    expect.hasAssertions();

    const process = await playTheHost([
      "ask",
      "read",
      "deny",
      "askAgain",
      "read",
      "allow",
      "askAgain",
      "read",
      "askAgain",
      "read",
      "deny",
      "endTurn",
      "read",
      "askAgain",
      "read",
      "allow",
    ]);

    expect(process.wrongDecisions).toStrictEqual({
      allowedAfterDeniedTogether: [],
      answeredBothWays: [],
    });
  });
});

describe("the stand-in's output", () => {
  it("is ending once the test ended it, before the Host has read the end", () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.open(place);

    const process = standIn.last(place.sessionId);
    const before = process.ending;

    process.end();

    expect([before, process.ending, process.ended]).toStrictEqual([false, true, false]);
  });

  it("is ending once a close ended it", () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.open(place);

    const process = standIn.last(place.sessionId);

    process.close();

    expect(process.ending).toBe(true);
  });
});
