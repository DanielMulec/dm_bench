import { codeOf, within } from "#test/host/steps.ts";
import { describe, expect, it } from "vitest";
import type { Result } from "@dm-bench/contract";
import { withSession } from "#test/host/with-host.ts";

/* E4 of ticket 2's test Client: two calls that wait under the same owner, such as two texts whose
   id the Host cannot read, are each answered; the second does not push the first out. */

// Long enough for two answers on the Mac, far less than a test's time limit.
const waitLimit = 1000;

const codesOf = (
  answers: readonly Result<unknown, string>[] | "still waiting",
): readonly string[] | "still waiting" =>
  answers === "still waiting" ? answers : answers.map((answer) => codeOf(answer));

describe("two texts sent at once whose id cannot be read", () => {
  it("each get their answer", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client }) => {
      const both = Promise.all([client.sendText("not json"), client.sendText("not json either")]);
      const answers = await within(waitLimit, both, "still waiting" as const);

      await client.close();

      return codesOf(answers);
    });

    expect(seen).toStrictEqual(["invalidMessage", "invalidMessage"]);
  });
});
