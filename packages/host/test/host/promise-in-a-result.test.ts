import type { Scene, Shown } from "./failing-calls.ts";
import { describe, expect, it } from "vitest";
import { runScene, scenes, shown } from "./failing-calls.ts";
import type { HowItFails } from "#test/stand-ins/failures.ts";
import { Recorders } from "#test/stress/recorders.ts";

/* A Harness module that breaks its types can give back a result that holds, where the Host checks
   it, a promise that rejects once the call is over: as the words of a failed result, or as the
   process an open gives. The check refuses it as no result, so the call fails as it fails by a
   throw; and the promise goes to the background work, which owns its rejection, so that it ends
   nothing. Its outcome is left aside, as that of a promise given back in place of a result: the
   call was judged at once. */

// The calls whose result the Host checks, in the scenes in which each fails.
const withAResult = {
  "answer to a deny at a stop": scenes["answer to a deny at a stop"],
  "answer to a permission request": scenes["answer to a permission request"],
  "close at a second stopTurn": scenes["close at a second stopTurn"],
  interrupt: scenes.interrupt,
  open: scenes.open,
  send: scenes.send,
} satisfies Record<string, Scene>;

// What a run of a scene shows, and the rejections and exceptions nobody handled during it.
interface Heard {
  readonly heard: readonly string[];
  readonly run: Shown;
}

const heardIn = async (scene: Scene, how: HowItFails): Promise<Heard> => {
  const recorders = new Recorders();
  const run = shown(await runScene(scene, how));

  return { heard: await recorders.stop(), run };
};

describe.each(Object.entries(withAResult))(
  "a Harness call whose failed result has a promise that rejects later as its words (%s)",
  (_name, scene: Scene) => {
    it("fails as it fails by a throw, and the rejection ends nothing", async () => {
      expect.hasAssertions();

      const thrown = await heardIn(scene, "throw");
      const given = await heardIn(scene, "giveRejectingWords");

      expect(given).toStrictEqual(thrown);
    });
  },
);

describe.each([
  ["an open that gives it as its process", scenes.open, "giveRejectingValue"],
  ["an open that gives it as the send of its process", scenes.open, "giveRejectingSend"],
  ["an open that gives it beside a failure's words", scenes.open, "giveRejectingBeside"],
  ["an output whose iterator gives it as its next", scenes.iterate, "giveRejectingNext"],
] as const)("a promise that rejects later, in %s", (_name, scene: Scene, how: HowItFails) => {
  it("fails as it fails by a throw, and the rejection ends nothing", async () => {
    expect.hasAssertions();

    const thrown = await heardIn(scene, "throw");
    const given = await heardIn(scene, how);

    expect(given).toStrictEqual(thrown);
  });
});
