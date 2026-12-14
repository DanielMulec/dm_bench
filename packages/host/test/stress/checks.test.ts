import type { Item, JsonValue, SessionView } from "@dm-bench/contract";
import { describe, expect, it } from "vitest";
import { differentViews, failedAttach, shownLateAsks, unreported } from "./checks.ts";
import { failureAt } from "./harness-acts.ts";

/* The checks the stress test makes at the end of a run, on what it collected: each says what it
   found wrong, and nothing when all is well. */

const request = (input: JsonValue): Item => ({
  input,
  itemId: "item-1",
  position: 0,
  requestId: "request-1",
  status: "open",
  toolName: "Write",
  type: "permissionRequest",
});

const viewWith = (items: readonly Item[]): SessionView => ({ items, sequence: 3, state: "ready" });

describe("the check that no failure goes unreported", () => {
  it("names each injected message that no place holds, also as a part of a longer text", () => {
    expect.hasAssertions();
    expect(
      unreported(
        ["injected failure 1 (send, throw)", "turn failure at step 4", "process error at step 9"],
        ["The Harness failed: injected failure 1 (send, throw)", "turn failure at step 4"],
      ),
    ).toStrictEqual(["process error at step 9"]);
  });
});

const stepOne = 1;

const stepTen = 10;

describe("the words of a failure the run injects at a step", () => {
  it("are not found in the words of a later step whose number begins the same", () => {
    expect.hasAssertions();

    const atOne = failureAt("endTurn", stepOne);

    expect(
      unreported([atOne], [`The turn failed: ${failureAt("endTurn", stepTen)}`]),
    ).toStrictEqual([atOne]);
  });
});

describe("the check that a late ask is never shown", () => {
  it("names a late ask whose input a view shows as a permission request", () => {
    expect.hasAssertions();

    const views = [viewWith([request({ step: 7 })]), viewWith([request({ step: 5 })])];

    expect(shownLateAsks([{ step: 3 }, { step: 7 }], views)).toStrictEqual([{ step: 7 }]);
  });
});

describe("the check that every Client sees what the observer sees", () => {
  it("names each Client whose view differs from the observer's", () => {
    expect.hasAssertions();
    expect(
      differentViews(viewWith([]), [
        { name: "client 0", view: viewWith([]) },
        { name: "client 1", view: { ...viewWith([]), state: "running" } },
      ]),
    ).toStrictEqual(["client 1"]);
  });
});

describe("the check that an attach fails only where it may", () => {
  it("names an attach that failed while the Host served, and passes one whose connection closed or that came during the stop", () => {
    expect.hasAssertions();
    expect([
      failedAttach({ code: "unknownSession", stopCalled: false }),
      failedAttach({ code: "hostStopping", stopCalled: false }),
      failedAttach({ code: "invalidMessage", stopCalled: true }),
      failedAttach({ code: "connectionClosed", stopCalled: false }),
      failedAttach({ code: "hostStopping", stopCalled: true }),
    ]).toStrictEqual([true, true, true, false, false]);
  });
});
