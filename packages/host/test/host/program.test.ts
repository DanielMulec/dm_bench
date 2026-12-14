import { codeOf, startSession, valueOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing } from "./views.ts";
import type { Behaviour } from "#test/stand-ins/stand-in-process.ts";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { runProgram } from "@dm-bench/host";
import { testLimits } from "./with-host.ts";
import { z } from "zod";

/* The Host as a program, run in the test's own process: it writes one JSON line with its address,
   writes what it reports as JSON lines to its error output, stops when it is told to, and ends
   with exit code 1 when a process was not confirmed ended. */

const addressLine = z.object({ url: z.string() });

// What the program wrote, and the code it ended with.
interface Ran<Seen> {
  readonly code: number;
  readonly errors: readonly string[];
  readonly output: readonly string[];
  readonly seen: Seen;
}

// How the test settles the program's wait for its stop.
interface StopTrigger {
  readonly reject: (cause: unknown) => void;
  readonly resolve: (reason: string) => void;
}

// The test tells the program to stop, as a signal does.
const tellAsked = (stop: StopTrigger): void => {
  stop.resolve("the test");
};

/* Runs the program with a stand-in, lets the test act as a Client on the address it wrote, then
   tells it to stop and waits for its end. */
const runWith = async <Seen>(
  behaviour: Behaviour,
  act: (url: string, standIn: Readonly<StandIn>) => Promise<Seen>,
  tellToStop: (stop: StopTrigger) => void = tellAsked,
): Promise<Ran<Seen>> => {
  const standIn = new StandIn(behaviour);
  const errors: string[] = [];
  const output: string[] = [];
  const address = Promise.withResolvers<string>();
  const stop = Promise.withResolvers<string>();

  const ended = runProgram({
    harness: standIn,
    limits: testLimits,
    stopWhen: stop.promise,
    writeError: (line) => {
      errors.push(line);
    },
    writeOutput: (line) => {
      output.push(line);
      address.resolve(addressLine.parse(JSON.parse(line)).url);
    },
  });

  const seen = await act(await address.promise, standIn);

  tellToStop(stop);

  const code = await ended;

  return { code, errors, output, seen };
};

// Far within a test's time limit; the program's stop with the test's limits takes well under it.
const closeLimit = 2000;

const obliging: Behaviour = { onClose: "end", onInterrupt: "endTurn" };

describe("the Host as a program", () => {
  it("writes one JSON line with its address, serves a Client there, and ends with 0 when told to stop", async () => {
    expect.hasAssertions();

    const { code, errors, output, seen } = await runWith(obliging, async (url) => {
      const client = await connectTestClient(url);
      const added = await client.request("addProject", { path: "/tmp/a-project" });

      await client.close();

      return codeOf(added);
    });

    expect({ code, errors, lines: output.length, seen }).toStrictEqual({
      code: 0,
      errors: [],
      lines: 1,
      seen: "ok",
    });
  });

  it("writes what it reports as JSON lines to its error output", async () => {
    expect.hasAssertions();

    const { errors, seen } = await runWith(obliging, async (url, standIn) => {
      const client = await connectTestClient(url);
      const sessionId = await startSession(client);

      valueOf(await client.attach(sessionId));
      await client.request("sendPrompt", { prompt: hello, sessionId });
      standIn.last(sessionId).endTurn();
      await viewWhen(client, sessionId, showing("ready"));
      standIn.last(sessionId).piece("stray");
      await client.close();

      return sessionId;
    });

    expect(errors).toStrictEqual([
      JSON.stringify({
        failure: `Session ${seen}: The Harness sent a piece of text when no turn ran; it was dropped.`,
      }),
    ]);
  });
});

describe("the Host as a program, when its wait for the stop fails", () => {
  it("stops the Host all the same, and says why in its error output", async () => {
    expect.hasAssertions();

    const { code, errors, seen } = await runWith(
      obliging,
      async (url) => {
        const client = await connectTestClient(url);

        valueOf(await client.request("addProject", { path: "/tmp/a-project" }));

        return client;
      },
      (stop) => {
        stop.reject(new Error("The standard input broke."));
      },
    );

    const closed = await within(closeLimit, seen.closed(), "still open" as const);

    expect({ closed, code, errors }).toStrictEqual({
      closed: "closed",
      code: 0,
      errors: [
        JSON.stringify({ failure: "The wait for the stop failed: The standard input broke." }),
      ],
    });
  });
});

describe("the Host as a program, when a process was not confirmed ended", () => {
  it("ends with 1, and names the process in its error output", async () => {
    expect.hasAssertions();

    const { code, errors, seen } = await runWith(
      { onClose: "never", onInterrupt: "nothing" },
      async (url) => {
        const client = await connectTestClient(url);
        const sessionId = await startSession(client);

        await client.request("sendPrompt", { prompt: hello, sessionId });
        await client.close();

        return sessionId;
      },
    );

    expect({ code, errors }).toStrictEqual({
      code: 1,
      errors: [
        JSON.stringify({
          failure: `Session ${seen} was not confirmed ended: The Harness did not confirm within 0.3 s that its process ended. It may still be running.`,
        }),
      ],
    });
  });
});
