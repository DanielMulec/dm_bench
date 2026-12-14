import type { Plan, Step, StoppingPlan } from "./plan.ts";
import { describe, expect, it } from "vitest";
import { runWithStop, runWithoutStop } from "./run.ts";

/* Each failure the stress test found, kept as a test of its own with the sequence fixed
   (CODING_STANDARDS.md, "A found failure stays"). Each sequence is the one fast-check shrank it
   to, with its seed, written in the form plans have now; a Client settles after each step where
   the failure shows that way, and a comment says so where it needs the timing. */

// How the stand-in's processes answered when these were found: the stand-in's default.
const obliging = { onClose: "end", onInterrupt: "endTurn" } as const;

// The Client settles: it waits until the Host answered all it sent.
const settled: Step = { action: { act: "settle", client: 0 }, pause: "none" };

const plan = (steps: readonly Step[]): Plan => ({
  behaviour: obliging,
  clients: 1,
  sessions: 1,
  steps,
});

const stopping = (beforeTheStop: readonly Step[], afterTheStop: readonly Step[]): StoppingPlan => ({
  afterTheStop,
  beforeTheStop,
  behaviour: obliging,
  clients: 1,
  sessions: 1,
});

describe("failures of the Host the stress test found", () => {
  /* Seed 1535950667 (property 1). A Harness that throws an object with words when the Host opens
     a process: the Host said only "Something that is not an Error was thrown.", so the failure's
     words were never reported. Fixed in described.ts (d427ec1). */
  it("reports the words of an object a Harness throws on opening a process", async () => {
    expect.hasAssertions();

    const problems = await runWithoutStop(
      plan([
        {
          action: { act: "failNext", call: "open", harness: true, how: "throwOther" },
          pause: "none",
        },
        { action: { act: "prompt", client: 0, session: 0 }, pause: "none" },
        settled,
        { action: { act: "piece", harness: true, session: 0 }, pause: "1 ms" },
      ]),
    );

    expect(problems).toStrictEqual([]);
  });

  /* Seed -699551045 (property 2). The same, for an interrupt that throws such an object: the
     stop's answer and its failure item lacked the words. */
  it("reports the words of an object a Harness throws on an interrupt", async () => {
    expect.hasAssertions();

    const problems = await runWithStop(
      stopping(
        [
          {
            action: { act: "failNext", call: "interrupt", harness: true, how: "throwOther" },
            pause: "none",
          },
          { action: { act: "prompt", client: 0, session: 0 }, pause: "none" },
          settled,
          { action: { act: "stopTurn", client: 0, session: 0 }, pause: "1 ms" },
          settled,
        ],
        [],
      ),
    );

    expect(problems).toStrictEqual([]);
  });
});

describe("failures of the stress test itself that it found", () => {
  /* Seed 1424136177 (property 2). A Client begins to connect and stop() comes at once: the Host
     stops listening before it takes the connection, and refuses it. The runner called that a
     refusal while the Host served; it is one only when stop() had not been called when the
     refusal came. This one needs the timing: the connect and the stop with no pause between. */
  it("takes a connection begun just before the stop and refused as no failure", async () => {
    expect.hasAssertions();

    const problems = await runWithStop(
      stopping([{ action: { act: "connect", client: 0 }, pause: "none" }], []),
    );

    expect(problems).toStrictEqual([]);
  });

  /* Property 2. A frame that is not a message, sent while the Host stops: the connection closed
     before the Host answered, and the test Client failed the call. A closed connection is an
     outcome the Host may give; the runner now takes it as one. */
  it("takes a connection that closes before the answer to an invalid frame as no failure", async () => {
    expect.hasAssertions();

    const problems = await runWithStop(
      stopping([], [{ action: { act: "invalidFrame", client: 0 }, pause: "none" }]),
    );

    expect(problems).toStrictEqual([]);
  });

  /* Property 2. An upgrade begun and finished by hand before the stop: the WebSocket it became
     read nothing after the switch, so it never saw the Host close it and looked open after the
     stop. The upgrade begun by hand now reads and drops what comes, so that it sees the close. */
  it("sees the Host close a WebSocket opened by hand", async () => {
    expect.hasAssertions();

    const problems = await runWithStop(
      stopping(
        [
          { action: { act: "beginUpgrade", upgrade: true }, pause: "none" },
          { action: { act: "finishUpgrade", upgrade: true }, pause: "1 turn" },
          { action: { act: "prompt", client: 0, session: 0 }, pause: "3 ms" },
        ],
        [],
      ),
    );

    expect(problems).toStrictEqual([]);
  });

  /* Property 1, found by developer 12. A Session whose output could not be read, stopped by a
     Client that then connects anew: its stop's answer was lost with the connection, so the end of
     the run did not wait for the close that stop began, and saw the Session still closing. The
     end now lets such a close end before it looks. */
  it("lets the close of a Session whose output could not be read end before it looks at it", async () => {
    expect.hasAssertions();

    const problems = await runWithoutStop({
      behaviour: obliging,
      clients: 3,
      sessions: 3,
      steps: [
        {
          action: { act: "failNext", call: "iterate", harness: true, how: "result" },
          pause: "none",
        },
        { action: { act: "prompt", client: 0, session: 2 }, pause: "none" },
        { action: { act: "stopTurn", client: 2, session: 2 }, pause: "none" },
        { action: { act: "beginUpgrade", upgrade: true }, pause: "none" },
        { action: { act: "connect", client: 2 }, pause: "none" },
      ],
    });

    expect(problems).toStrictEqual([]);
  });
});

describe("a check of the stress test that was wrong", () => {
  /* Seed -1039988289 (property 2), found by developer 14 and replayed by developer 15: shown in
     58 of 200 runs. The stand-in asks between two turns, behind a burst, and the next prompt
     comes 1 ms later: the Host takes the prompt before it reads the ask, which then reaches it in
     a running turn and is shown. The check called it late by the stand-in's time; the Host can
     only judge an ask by when it reads it (ADR 0012), so the stand-in now counts an ask as late
     only when no turn has begun by the time the Host reads it. This one needs the timing. */
  it("takes an ask made between two turns and read in the next as an ask of that turn", async () => {
    expect.hasAssertions();

    const problems = await runWithStop({
      afterTheStop: [],
      beforeTheStop: [
        { action: { act: "prompt", client: 0, session: 0 }, pause: "none" },
        { action: { act: "stopTurn", client: 0, session: 0 }, pause: "none" },
        { action: { act: "ask", harness: true, session: 0 }, pause: "3 ms" },
        { action: { act: "burst", harness: true, session: 0 }, pause: "2 turns" },
        { action: { act: "prompt", client: 0, session: 0 }, pause: "1 ms" },
        { action: { act: "ask", harness: true, session: 0 }, pause: "none" },
        {
          action: { act: "answer", client: 0, decision: "allow", session: 0, which: "newestOpen" },
          pause: "1 turn",
        },
      ],
      behaviour: { onClose: "never", onInterrupt: "endTurn" },
      clients: 2,
      sessions: 1,
    });

    expect(problems).toStrictEqual([]);
  });

  /* Seed -175417879 (property 1), found by developer 15 while writing the check that an ask is
     decided one way. Two asks under one id that wait together between turns are each refused with
     a deny; a first form of the check took the second deny for a second answer to one ask. */
  it("takes two denies for two asks under one id as no failure", async () => {
    expect.hasAssertions();

    const problems = await runWithoutStop({
      behaviour: obliging,
      clients: 1,
      sessions: 2,
      steps: [
        { action: { act: "failNext", call: "send", harness: true, how: "result" }, pause: "none" },
        { action: { act: "prompt", client: 0, session: 1 }, pause: "none" },
        { action: { act: "ask", harness: true, session: 0 }, pause: "2 turns" },
        { action: { act: "askAgain", harness: true, session: 1 }, pause: "none" },
        { action: { act: "askAgain", harness: true, session: 1 }, pause: "none" },
      ],
    });

    expect(problems).toStrictEqual([]);
  });
});

describe("a check of the stress test that a change of the Host made wrong", () => {
  /* Seed 290953031 (property 2), found by developer 15: once the Host read only the `next` of an
     iterator, an iterator whose other parts throw was no iterator to it, and the check still
     expected the words of the throw. */
  it("expects the Host's own words for an iterator whose parts throw", async () => {
    expect.hasAssertions();

    const problems = await runWithStop(
      stopping(
        [
          {
            action: { act: "failNext", call: "iterate", harness: true, how: "giveThrowingParts" },
            pause: "none",
          },
          { action: { act: "prompt", client: 0, session: 0 }, pause: "none" },
          { action: { act: "askAgain", harness: true, session: 0 }, pause: "1 ms" },
        ],
        [],
      ),
    );

    expect(problems).toStrictEqual([]);
  });
});
