import { describe, expect, it } from "vitest";
import { Ledger } from "./ledger.ts";

/* The stress test's ledger of the work it started and did not await: every answer must come
   within the limit, and a test Client that fails names its work. */

// Short, because the work that never ends is the one the test waits for in vain.
const waitLimit = 50;

describe("the ledger of the stress test", () => {
  it("names the work that failed and the work that did not end within the limit", async () => {
    expect.hasAssertions();

    const ledger = new Ledger();
    const seen: string[] = [];

    ledger.track("an answer", Promise.resolve("ok"), (value) => {
      seen.push(value);
    });
    ledger.track("a broken Client", Promise.reject(new Error("refused a message")));
    ledger.track("an answer that never comes", Promise.withResolvers<string>().promise);

    await ledger.settled(waitLimit);

    expect({ problems: ledger.problems, seen }).toStrictEqual({
      problems: [
        "a broken Client: the test Client failed: refused a message",
        "No outcome within 50 ms for: an answer that never comes",
      ],
      seen: ["ok"],
    });
  });
});
