import type { Item, Snapshot } from "@dm-bench/contract";
import { describe, expect, it } from "vitest";
import { followSession, takeSnapshotPart, viewOf } from "@dm-bench/contract";
import { allocatedBytes } from "./allocated-bytes.ts";

/* The speed limits of the spec hold for long Sessions only when building a Session's view grows
   with the number of its items, not faster. Ticket 2 had two versions that grew with its square
   and passed every other test. These tests count the bytes the view allocates for a Session and
   for one eight times as long: linear work grows about eight times, square work about 64 times. */
const shortSession = 1000;

const growthOfSession = 8;

const longSession = shortSession * growthOfSession;

const mostGrowth = 20;

const textItem = (position: number): Item => ({
  complete: false,
  itemId: `item-${position}`,
  position,
  text: "x",
  type: "text",
});

const positions = (count: number): readonly number[] =>
  Array.from({ length: count }, (_unused, position) => position);

const firstPart = 1;

const oneItem = 1;

// A snapshot of these items, `perPart` of them in each part.
const snapshotOf = (items: readonly Item[], perPart: number): readonly Snapshot[] => {
  const count = Math.max(firstPart, Math.ceil(items.length / perPart));

  return positions(count).map((index) => ({
    id: "attach-1",
    kind: "snapshot",
    last: index === count - firstPart,
    part: index + firstPart,
    sequence: 0,
    sessionId: "session-1",
    slices: items.slice(index * perPart, (index + firstPart) * perPart).map((item) => ({ item })),
    state: "running",
  }));
};

// The view a Client builds from the parts of a snapshot, one message at a time.
const viewAfterParts = (parts: readonly Snapshot[]): ReturnType<typeof viewOf> => {
  let following: ReturnType<typeof takeSnapshotPart> = { ok: true, value: followSession() };

  for (const part of parts) {
    following = following.ok ? takeSnapshotPart(following.value, part) : following;
  }

  return following.ok ? viewOf(following.value) : following;
};

// How many times the bytes grow from the short Session to the long one, for one way to build it.
const growthOf = async (
  build: (items: readonly Item[]) => ReturnType<typeof viewAfterParts>,
): Promise<number> => {
  const short = positions(shortSession).map((position) => textItem(position));
  const long = positions(longSession).map((position) => textItem(position));

  // The first run warms the code, so that neither count holds its compiling.
  await allocatedBytes(() => {
    build(short);
  });

  const shortBytes = await allocatedBytes(() => {
    build(short);
  });

  const longBytes = await allocatedBytes(() => {
    build(long);
  });

  return longBytes / shortBytes;
};

describe("the work of building a Session's view, as the Session grows", () => {
  it("grows with the items when every part of the snapshot holds one item", async () => {
    expect.hasAssertions();

    await expect(
      growthOf((items) => viewAfterParts(snapshotOf(items, oneItem))),
    ).resolves.toBeLessThan(mostGrowth);
  });

  it("grows with the items when one part holds them all", async () => {
    expect.hasAssertions();

    await expect(
      growthOf((items) => viewAfterParts(snapshotOf(items, items.length))),
    ).resolves.toBeLessThan(mostGrowth);
  });
});
