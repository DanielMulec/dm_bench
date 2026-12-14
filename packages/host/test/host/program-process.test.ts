import { codeOf, startSession, valueOf, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import type { Result } from "@dm-bench/contract";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { hello } from "./views.ts";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { z } from "zod";

/* The Host as the program it is, started as a process of its own: it writes the address a Client
   connects to, answers a prompt with the Harness that is not connected yet, and ends with 0 when
   its standard input ends. Whatever happens, the test ends the process it started. */

const main = fileURLToPath(new URL("../../src/main.ts", import.meta.url));

const addressLine = z.object({ url: z.string() });

const exited = z.tuple([z.number().nullable(), z.string().nullable()]);

const firstLine = z.tuple([z.string()]);

// How long the test may act on the program, well within the time limit of a test.
const actLimit = 3000;

const late: Result<never, "late"> = {
  failure: { code: "late", message: `The program did not end within ${actLimit} ms.` },
  ok: false,
};

/* Starts the program, lets the test act on its process and the address it wrote, and ends the
   process afterwards in every case: a watchdog ends a stuck test, not what the test started. A
   test that runs out of time never reaches a `finally`, so the act has a limit of its own. */
const withProgram = async <Seen>(
  act: (url: string, endInput: () => Promise<number | null>) => Promise<Seen>,
): Promise<Seen> => {
  const child = spawn(process.execPath, [main], { stdio: ["pipe", "pipe", "pipe"] });

  // Ends the program's standard input, as when the process that started it goes; gives its exit code.
  const endInput = async (): Promise<number | null> => {
    const exit = once(child, "exit");

    child.stdin.end();

    const [code] = exited.parse(await exit);

    return code;
  };

  const acting = async (): Promise<Result<Seen, "late">> => {
    const [line] = firstLine.parse(await once(createInterface({ input: child.stdout }), "line"));
    const seen = await act(addressLine.parse(JSON.parse(line)).url, endInput);

    return { ok: true, value: seen };
  };

  try {
    const seen = valueOf(await within(actLimit, acting(), late));

    return seen;
  } finally {
    child.kill("SIGKILL");
  }
};

describe("the Host's program, as a process of its own", () => {
  it("writes its address, answers a prompt that Claude Code is not connected yet, and ends with 0 when its input ends", async () => {
    expect.hasAssertions();

    const { code, sent } = await withProgram(async (url, endInput) => {
      const client = await connectTestClient(url);
      const sessionId = await startSession(client);
      const prompted = await client.request("sendPrompt", { prompt: hello, sessionId });

      await client.close();

      return { code: await endInput(), sent: prompted };
    });

    expect({ code, sent: codeOf(sent), words: sent }).toStrictEqual({
      code: 0,
      sent: "harnessUnavailable",
      words: {
        failure: { code: "harnessUnavailable", message: "Claude Code is not connected yet." },
        ok: false,
      },
    });
  });
});
