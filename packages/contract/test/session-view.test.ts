import type { Event, Item, Slice, Snapshot, viewOf } from "@dm-bench/contract";
import { describe, expect, it } from "vitest";
import { followSession, takeSnapshotPart } from "@dm-bench/contract";
import { viewAfterParts } from "./follow-through.ts";

const prompt: Item = {
  content: [{ text: "Say hello.", type: "text" }],
  itemId: "item-1",
  position: 0,
  type: "prompt",
};

const answer: Item = { complete: false, itemId: "item-2", position: 1, text: "Hel", type: "text" };

// The sequence number of the last event the snapshots of these tests hold.
const snapshotSequence = 4;

const firstPartNumber = 1;

const noEvent = 0;

const lastPart = (slices: readonly Slice[]): Snapshot => ({
  id: "attach-1",
  kind: "snapshot",
  last: true,
  part: firstPartNumber,
  sequence: snapshotSequence,
  sessionId: "session-1",
  slices,
  state: "running",
});

// The events after the snapshot, numbered on from its sequence as the Host numbers them.
const eventsOf = (changes: readonly Event["event"][]): readonly Event[] =>
  changes.map((event, index) => ({
    event,
    kind: "event",
    sequence: snapshotSequence + firstPartNumber + index,
    sessionId: "session-1",
  }));

const viewAfter = (snapshot: Snapshot, events: readonly Event[]): ReturnType<typeof viewOf> =>
  viewAfterParts([snapshot], events);

const refused = { failure: { code: "invalidMessage" }, ok: false };

const ready: Event["event"] = { state: "ready", type: "stateChanged" };

// A piece of the answer's text, streamed after the snapshot.
const streamed: Event["event"] = { itemId: "item-2", text: "lo", type: "textAppended" };

describe("following a Session", () => {
  it("show the items of a snapshot in the order of their position, whatever order they came in", () => {
    expect.hasAssertions();

    const view = viewAfter(lastPart([{ item: answer }, { item: prompt }]), []);

    expect(view).toStrictEqual({
      ok: true,
      value: { items: [prompt, answer], sequence: snapshotSequence, state: "running" },
    });
  });

  it("append streamed text to the text it streams into", () => {
    expect.hasAssertions();

    const events = eventsOf([streamed, { itemId: "item-2", text: ".", type: "textAppended" }]);

    const view = viewAfter(lastPart([{ item: prompt }, { item: answer }]), events);

    expect(view).toMatchObject({
      ok: true,
      value: { items: [prompt, { ...answer, text: "Hello." }], state: "running" },
    });
  });

  it("change the state, and replace an item under its id, also one that streamed text", () => {
    expect.hasAssertions();

    const answered: Item = { ...answer, complete: true, text: "Hello." };

    const events = eventsOf([streamed, { slice: { item: answered }, type: "itemPut" }, ready]);

    const view = viewAfter(lastPart([{ item: prompt }, { item: answer }]), events);

    expect(view).toMatchObject({ ok: true, value: { items: [prompt, answered], state: "ready" } });
  });

  it("refuse an event that leaves a gap after the snapshot, and one that repeats a number", () => {
    expect.hasAssertions();

    const events = eventsOf([ready, ready]);
    const first = events.slice(noEvent, firstPartNumber);

    const gap = viewAfter(lastPart([]), events.slice(firstPartNumber));
    const repeat = viewAfter(lastPart([]), [...first, ...first]);

    expect([gap, repeat]).toMatchObject([refused, refused]);
  });

  it("refuse streamed text for an item that is not a text", () => {
    expect.hasAssertions();

    const events = eventsOf([{ itemId: "item-1", text: "more", type: "textAppended" }]);

    expect(viewAfter(lastPart([{ item: prompt }]), events)).toMatchObject(refused);
  });

  it("refuse streamed text for a text that is complete", () => {
    expect.hasAssertions();

    const complete: Item = { ...answer, complete: true };
    const events = eventsOf([{ itemId: "item-2", text: "lo", type: "textAppended" }]);

    expect(viewAfter(lastPart([{ item: complete }]), events)).toMatchObject(refused);
  });
});

const answerText = JSON.stringify(answer);

const middle = answerText.indexOf("Hel");

const firstPortion = {
  itemId: "item-2",
  last: false,
  portion: 1,
  text: answerText.slice(noEvent, middle),
};

const lastPortion = { itemId: "item-2", last: true, portion: 2, text: answerText.slice(middle) };

describe("the order of the items", () => {
  it("put an item that comes before the last one in its place", () => {
    expect.hasAssertions();

    const events = eventsOf([{ slice: { item: prompt }, type: "itemPut" }]);

    expect(viewAfter(lastPart([{ item: answer }]), events)).toMatchObject({
      ok: true,
      value: { items: [prompt, answer] },
    });
  });

  it("put an item again after the items that share its position, as it was put last", () => {
    expect.hasAssertions();

    const first: Item = { ...answer, itemId: "item-a", position: 1 };
    const second: Item = { ...answer, itemId: "item-b", position: 1 };
    const firstAgain: Item = { ...first, text: "Hello" };
    const putAgain = eventsOf([{ slice: { item: firstAgain }, type: "itemPut" }]);
    const arrivals = lastPart([{ item: first }, { item: second }, { item: firstAgain }]);

    const assembled = viewAfter(arrivals, []);
    const followed = viewAfter(lastPart([{ item: first }, { item: second }]), putAgain);

    expect([assembled, followed]).toMatchObject([
      { ok: true, value: { items: [second, firstAgain] } },
      { ok: true, value: { items: [second, firstAgain] } },
    ]);
  });
});

describe("an item in portions", () => {
  it("join the portions of one item that came as consecutive events", () => {
    expect.hasAssertions();

    const events = eventsOf([
      { slice: firstPortion, type: "itemPut" },
      { slice: lastPortion, type: "itemPut" },
    ]);

    expect(viewAfter(lastPart([]), events)).toMatchObject({ ok: true, value: { items: [answer] } });
  });

  it("refuse another event of the Session between two portions of one item", () => {
    expect.hasAssertions();

    const events = eventsOf([
      { slice: firstPortion, type: "itemPut" },
      ready,
      { slice: lastPortion, type: "itemPut" },
    ]);

    expect(viewAfter(lastPart([]), events)).toMatchObject(refused);
  });

  it("refuse portions sent for one item that spell another", () => {
    expect.hasAssertions();

    const promptText = JSON.stringify(prompt);

    const events = eventsOf([
      { slice: { ...firstPortion, text: promptText.slice(noEvent, middle) }, type: "itemPut" },
      { slice: { ...lastPortion, text: promptText.slice(middle) }, type: "itemPut" },
    ]);

    expect(viewAfter(lastPart([]), events)).toMatchObject(refused);
  });

  it("refuse a portion that does not continue the one before", () => {
    expect.hasAssertions();

    const events = eventsOf([{ slice: lastPortion, type: "itemPut" }]);

    expect(viewAfter(lastPart([]), events)).toMatchObject(refused);
  });
});

describe("a snapshot in parts", () => {
  const firstPart: Snapshot = {
    id: "attach-1",
    kind: "snapshot",
    last: false,
    part: firstPartNumber,
    sessionId: "session-1",
    slices: [{ item: prompt }, firstPortion],
  };

  const secondPart = { ...lastPart([lastPortion]), part: firstPartNumber + firstPartNumber };

  it("join the portions of an item across the parts of a snapshot", () => {
    expect.hasAssertions();

    const view = viewAfterParts([firstPart, secondPart], []);

    expect(view).toMatchObject({ ok: true, value: { items: [prompt, answer] } });
  });

  it("refuse a snapshot that ends between the portions of an item", () => {
    expect.hasAssertions();

    expect(takeSnapshotPart(followSession(), lastPart([firstPortion]))).toMatchObject(refused);
  });

  it("refuse a snapshot part that does not follow the part before it", () => {
    expect.hasAssertions();

    expect(takeSnapshotPart(followSession(), secondPart)).toMatchObject(refused);
  });
});
