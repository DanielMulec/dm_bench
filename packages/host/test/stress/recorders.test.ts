import { describe, expect, it } from "vitest";
import { Recorders } from "./recorders.ts";
import { setImmediate as nextTurn } from "node:timers/promises";

/* The stress test hears a rejection that nobody handled and an exception that nobody caught
   while it runs, which Vitest does not report once a test listens for them itself. */

describe("the recorders of the stress test", () => {
  it("hear a rejection nobody handled and an exception nobody caught", async () => {
    expect.hasAssertions();

    const recorders = new Recorders();
    const leftAlone = [Promise.reject(new Error("left alone"))];

    setImmediate(() => {
      throw new Error("nobody caught");
    });
    await nextTurn();

    expect({ heard: await recorders.stop(), leftAlone: leftAlone.length }).toStrictEqual({
      heard: [
        "A rejection nobody handled: left alone",
        "An exception nobody caught: nobody caught",
      ],
      leftAlone: 1,
    });
  });
});
