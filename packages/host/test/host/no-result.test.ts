import { answerLimit, runScene, scenes, shown } from "./failing-calls.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing } from "./views.ts";
import { viewWhen, within } from "./steps.ts";
import { withSession, withTurn } from "./with-host.ts";
import type { Scene } from "./failing-calls.ts";
import type { StopReport } from "@dm-bench/host";

/* A Harness module that breaks its types can give back, in place of the result of a call,
   something that is no result: nothing, null, a number, an object of another shape, a promise, a
   promise that rejects once the call is over, or an object whose parts throw when they are read. The Host trusts nothing a call gives back: each
   such call fails as the same call fails by a throw, with the same answers to the Client, as many
   failure items (their words differ), the same state, as many calls of close, and a stop of the
   Host whose report and failure report are the same. */

const givesNoResult = [
  "giveNothing",
  "giveNull",
  "giveNumber",
  "giveAnotherObject",
  "givePromise",
  "giveRejecting",
  "giveThrowingParts",
] as const;

describe.each(Object.entries(scenes))(
  "a Harness call that gives back no result (%s)",
  (_name, scene: Scene) => {
    it.each(givesNoResult)("fails by %s as it fails by a throw", async (how) => {
      expect.hasAssertions();

      const thrown = shown(await runScene(scene, "throw"));
      const given = shown(await runScene(scene, how));

      expect(given).toStrictEqual(thrown);
    });
  },
);

// The words the Host gives for a call that gives back no result: the Harness gave it none.
const noResultWords = "Something that is not a result was given back.";

describe("a send that gives back no result", () => {
  it("is answered and shown with the Host's own words", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      standIn.failNext("send", "giveNothing");

      const sent = await within(
        answerLimit,
        client.request("sendPrompt", { prompt: hello, sessionId }),
        "late" as const,
      );

      const view = await viewWhen(client, sessionId, showing("ready"));

      await client.close();

      return { failures: failuresOf(view), sent };
    });

    expect(seen).toStrictEqual({
      failures: [`The Harness did not take the prompt: ${noResultWords}`],
      sent: { failure: { code: "harnessUnavailable", message: noResultWords }, ok: false },
    });
  });
});

// The Sessions a report of the Host's stop names as not confirmed ended, or that it did not end.
const namedIn = (stopped: StopReport | "not ended"): readonly string[] | "not ended" =>
  stopped === "not ended"
    ? stopped
    : stopped.sessions.notConfirmed.map(({ sessionId }) => sessionId);

/* How long the test waits for the Host's stop: a deadline of the test, above the test Host's
   limits for the processes, the connections and the work, which follow one another. */
const stopLimit = 2000;

describe("the Host's stop, when the close of a process gives back no result", () => {
  it("ends within its limits and names the Session as not confirmed ended", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, host, sessionId, standIn }) => {
      standIn.failNext("close", "giveNothing");
      await client.close();

      return { sessionId, stopped: await within(stopLimit, host.stop(), "not ended" as const) };
    });

    expect(namedIn(seen.stopped)).toStrictEqual([seen.sessionId]);
  });
});

describe("an open that gives an object without a process's calls in place of its process", () => {
  it("fails as an open fails by a throw", async () => {
    expect.hasAssertions();

    const thrown = shown(await runScene(scenes.open, "throw"));
    const given = shown(await runScene(scenes.open, "giveEmptyProcess"));

    expect(given).toStrictEqual(thrown);
  });
});
