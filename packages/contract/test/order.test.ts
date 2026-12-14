import type { Event, Item, Snapshot } from "@dm-bench/contract";
import {
  array,
  check,
  constantFrom,
  defaultReportMessage,
  integer,
  interruptAfterTimeLimit,
  property,
  tuple,
} from "fast-check";
import { describe, expect, it } from "vitest";
import { viewAfterParts } from "./follow-through.ts";

/* The order the view keeps, said the plain way: an item that is put goes after every other item
   with its position, and the items stay sorted by position. The view gets there without sorting
   at every step; this test holds that it ends with the same order. */
const putPlainly = (items: readonly Item[], item: Item): readonly Item[] =>
  [...items.filter(({ itemId }) => itemId !== item.itemId), item].toSorted(
    (first, second) => first.position - second.position,
  );

const largestPosition = 3;

const firstSequence = 1;

type Put = readonly [itemId: string, position: number];

// Few ids and few positions, so that ids come again and positions are shared.
const somePuts = array(
  tuple(
    constantFrom("item-a", "item-b", "item-c", "item-d"),
    integer({ max: largestPosition, min: 0 }),
  ),
  { maxLength: 12 },
);

const textItem = ([itemId, position]: Put, index: number): Item => ({
  complete: false,
  itemId,
  position,
  text: `version ${index}`,
  type: "text",
});

const snapshotOf = (items: readonly Item[]): Snapshot => ({
  id: "attach-1",
  kind: "snapshot",
  last: true,
  part: 1,
  sequence: 0,
  sessionId: "session-1",
  slices: items.map((item) => ({ item })),
  state: "running",
});

const eventsPutting = (items: readonly Item[]): readonly Event[] =>
  items.map((item, index) => ({
    event: { slice: { item }, type: "itemPut" },
    kind: "event",
    sequence: index + firstSequence,
    sessionId: "session-1",
  }));

const plainOrder = (items: readonly Item[]): readonly Item[] => {
  let ordered: readonly Item[] = [];

  for (const item of items) {
    ordered = putPlainly(ordered, item);
  }

  return ordered;
};

// A slow shrink then ends as a failure with its counterexample, not as a run ended by the watch.
const propertyTimeLimit = 20_000;

const propertyTime = {
  plugins: [interruptAfterTimeLimit(propertyTimeLimit, { failOnInterrupt: true })],
};

describe("the order of the items, for any puts", () => {
  it("is the plain order, whether the items came in a snapshot or as events", () => {
    expect.hasAssertions();

    const details = check(
      property(somePuts, somePuts, (inSnapshot: readonly Put[], asEvents: readonly Put[]) => {
        const arrived = inSnapshot.map((each: Put, index: number) => textItem(each, index));

        const put = asEvents.map((each: Put, index: number) =>
          textItem(each, index + arrived.length),
        );

        const view = viewAfterParts([snapshotOf(arrived)], eventsPutting(put));

        expect(view).toMatchObject({
          ok: true,
          value: { items: plainOrder([...arrived, ...put]) },
        });
      }),
      propertyTime,
    );

    expect(defaultReportMessage(details)).toBeUndefined();
  });
});
