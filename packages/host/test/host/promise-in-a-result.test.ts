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

describe("an open that gives a promise that rejects later as its process", () => {
  it("fails as an open fails by a throw, and the rejection ends nothing", async () => {
    expect.hasAssertions();

    const thrown = await heardIn(scenes.open, "throw");
    const given = await heardIn(scenes.open, "giveRejectingValue");

    expect(given).toStrictEqual(thrown);
  });
});
