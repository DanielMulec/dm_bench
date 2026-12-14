import { describe, expect, it } from "vitest";
import { StandIn } from "./stand-in-harness.ts";
import type { StandInProcess } from "./stand-in-process.ts";
import { hello } from "#test/host/views.ts";

/* What the stand-in itself records, for the stress test: whether an ask came when its process ran
   no turn or a stop of the turn had begun, and whether the output of a process is ending. */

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
