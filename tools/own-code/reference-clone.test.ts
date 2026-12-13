import { describe, expect, it } from "vitest";
import { judgeClone } from "./reference-clone.ts";

describe("the comparison of a reference repository's clone with its pinned commit", () => {
  it("accepts a clone at the pinned commit without a note", () => {
    expect.hasAssertions();

    const verdict = judgeClone({ found: "909192d8", name: "t3code", pinned: "909192d8" });

    expect(verdict).toStrictEqual({ state: "at the pin" });
  });

  it("accepts a clone at another commit and says which commit the run compares with", () => {
    expect.hasAssertions();

    const verdict = judgeClone({ found: "aaaa1111", name: "orca", pinned: "cf150aa2" });

    expect(verdict).toStrictEqual({
      note: "The clone of orca is at commit aaaa1111, and tools/own-code/reference-pins.json pins cf150aa2. This run compares with aaaa1111; GitHub compares with the pinned commit. Whoever pulls the clone moves the pin in the same change.",
      state: "at another commit",
    });
  });

  it("refuses a reference repository that is not on the machine", () => {
    expect.hasAssertions();

    const verdict = judgeClone({ found: "", name: "t3code", pinned: "909192d8" });

    expect(verdict).toStrictEqual({
      note: "There is no clone of t3code in the reference folder. This check needs both reference repositories on the machine; GitHub runs it for every pushed commit that changes code.",
      state: "missing",
    });
  });
});
