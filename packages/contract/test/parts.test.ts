import type {
  HostMessage,
  Item,
  JsonValue,
  SessionNow,
  Snapshot,
  viewOf,
} from "@dm-bench/contract";
import {
  array,
  boolean,
  check,
  constant,
  constantFrom,
  defaultReportMessage,
  integer,
  interruptAfterTimeLimit,
  json,
  nat,
  oneof,
  property,
  record,
  shuffledSubarray,
  string,
  tuple,
} from "fast-check";
import { describe, expect, it } from "vitest";
import {
  itemPutEvents,
  jsonValueSchema,
  readHostMessage,
  smallestMessageLimit,
  snapshotParts,
  textAppendedEvents,
  writeMessage,
} from "@dm-bench/contract";
import { viewAfterParts } from "./follow-through.ts";

const encoder = new TextEncoder();

const sizeOf = (text: string): number => encoder.encode(text).byteLength;

// The largest UTF-16 code unit, 0xFFFF.
const largestCodeUnit = 65_535;

// Any UTF-16 code unit, lone surrogates included, so that JSON has to escape some of them.
const anyCodeUnit = integer({ max: largestCodeUnit, min: 0 }).map((code) =>
  String.fromCodePoint(code),
);

// Texts up to several times the smallest limit, so that items come in portions and parts fill up.
const anyText = oneof(
  string({ maxLength: 12_000, size: "max", unit: "binary" }),
  string({ maxLength: 6000, size: "max", unit: anyCodeUnit }),
);

const someText = string({ maxLength: 2000, minLength: 1, unit: anyCodeUnit });

const anId = string({ maxLength: 100, minLength: 1, unit: anyCodeUnit });

// JavaScript treats a key named "__proto__" with care, and Zod once dropped it from a record.
const withProtoKey = jsonValueSchema.parse(JSON.parse('{"__proto__":{"inner":[null,-1.5]}}'));

const anyJson = json({ maxDepth: 3 }).map((text: string): JsonValue =>
  jsonValueSchema.parse(JSON.parse(text)),
);

const someJson = oneof(anyJson, constant(withProtoKey));

// The objects JSON gives a Client have the usual prototype, so the generated ones have it too.
const plainObjects = { noNullPrototype: true };

const textBlock = record({ text: someText, type: constant("text") }, plainObjects);

const promptBody = record(
  { content: array(textBlock, { maxLength: 3, minLength: 1 }), type: constant("prompt") },
  plainObjects,
);

const permissionRequestBody = record(
  {
    input: someJson,
    requestId: anId,
    status: constantFrom("open", "allowed", "denied", "withdrawn"),
    toolName: someText,
    type: constant("permissionRequest"),
  },
  plainObjects,
);

const itemBody = oneof(
  promptBody,
  record({ complete: boolean(), text: anyText, type: constant("text") }, plainObjects),
  permissionRequestBody,
  record({ message: someText, type: constant("failure") }, plainObjects),
);

// An item without the id and the position that the test gives it.
type ItemBody = Item extends infer Each
  ? Each extends Item
    ? Omit<Each, "itemId" | "position">
    : never
  : never;

const withIds = (prefix: string, bodies: readonly ItemBody[]): readonly Item[] =>
  bodies.map((body, position) => ({ ...body, itemId: `${prefix}${position}`, position }));

// Items with ids of their own and positions in the order given, then put in any order.
const someItems = tuple(
  string({ maxLength: 90, unit: anyCodeUnit }),
  array(itemBody, { maxLength: 8 }),
).chain(([prefix, bodies]: readonly [string, readonly ItemBody[]]) =>
  shuffledSubarray([...withIds(prefix, bodies)], { minLength: bodies.length }),
);

const aSession = record(
  {
    items: someItems,
    sequence: nat(),
    sessionId: anId,
    state: constantFrom(
      "ready",
      "running",
      "waitingForAnswer",
      "stopping",
      "closing",
      "stopNotConfirmed",
    ),
  },
  plainObjects,
);

const limitsTried = 4;

const largestLimitTried = smallestMessageLimit * limitsTried;

const aLimit = integer({ max: largestLimitTried, min: smallestMessageLimit });

/* A property stops after this time and counts as failed then, so that a run that does not end
   comes back as a failure. Shrinking a counterexample of long texts takes most of the time. */
const propertyTimeLimit = 20_000;

const propertyTime = {
  numRuns: 60,
  plugins: [interruptAfterTimeLimit(propertyTimeLimit, { failOnInterrupt: true })],
};

const read = (texts: readonly string[]): readonly HostMessage[] =>
  texts.flatMap((text) => {
    const reading = readHostMessage(text);

    return reading.ok ? [reading.value] : [];
  });

// What a Client got: the texts of the messages, and the view it built from them.
interface Delivered {
  readonly texts: readonly string[];
  readonly view: ReturnType<typeof viewOf>;
}

const firstPortion = 1;

// The ids of the items in the order their first slice arrived.
const arrivalOrder = (parts: readonly Snapshot[]): readonly string[] =>
  parts.flatMap(({ slices }) =>
    slices.flatMap((slice) => {
      if ("item" in slice) {
        return [slice.item.itemId];
      }

      return slice.portion === firstPortion ? [slice.itemId] : [];
    }),
  );

// What a Client gets from a snapshot made at this limit.
const snapshotAt = (
  attachId: string,
  session: SessionNow,
  limit: number,
): Delivered & { readonly order: readonly string[] } => {
  const parts = snapshotParts(attachId, session, limit);
  const texts = parts.ok ? parts.value.map((message) => writeMessage(message)) : [];
  const received = read(texts).filter((message) => message.kind === "snapshot");

  return { order: arrivalOrder(received), texts, view: viewAfterParts(received, []) };
};

const emptySession = { items: [], sequence: 0, sessionId: "session-1", state: "running" } as const;

// What a Client gets from the events that put one item after an empty snapshot.
const itemPutAt = (item: Item, limit: number): Delivered => {
  const empty = snapshotParts("attach-1", emptySession, limit);
  const events = itemPutEvents({ item, sequence: 1, sessionId: "session-1" }, limit);
  const texts = events.ok ? events.value.map((message) => writeMessage(message)) : [];
  const received = read(texts).filter((message) => message.kind === "event");

  return { texts, view: viewAfterParts(empty.ok ? empty.value : [], received) };
};

// What a Client gets from the events that append a text to an empty text item of a snapshot.
const textAppendedAt = (text: string, limit: number): Delivered => {
  const item: Item = { complete: false, itemId: "item-1", position: 0, text: "", type: "text" };
  const before = snapshotParts("attach-1", { ...emptySession, items: [item] }, limit);

  const events = textAppendedEvents(
    { itemId: "item-1", sequence: 1, sessionId: "session-1", text },
    limit,
  );

  const texts = events.ok ? events.value.map((message) => writeMessage(message)) : [];
  const received = read(texts).filter((message) => message.kind === "event");

  return { texts, view: viewAfterParts(before.ok ? before.value : [], received) };
};

const oversized = (texts: readonly string[], limit: number): readonly number[] =>
  texts.flatMap((text) => (sizeOf(text) > limit ? [sizeOf(text)] : []));

const byPosition = (first: Item, second: Item): number => first.position - second.position;

describe("the largest size of a message, for any limit", () => {
  it("bring a Client up to date in parts at or below the limit, newest item first, for any Session", () => {
    expect.hasAssertions();

    const details = check(
      property(anId, aSession, aLimit, (attachId: string, session: SessionNow, limit: number) => {
        const { order, texts, view } = snapshotAt(attachId, session, limit);
        const { sequence, state } = session;
        const newestFirst = session.items.toSorted(byPosition).toReversed();

        expect(oversized(texts, limit)).toStrictEqual([]);
        expect(order).toStrictEqual(newestFirst.map(({ itemId }) => itemId));
        expect(view).toStrictEqual({
          ok: true,
          value: { items: session.items.toSorted(byPosition), sequence, state },
        });
      }),
      propertyTime,
    );

    expect(defaultReportMessage(details)).toBeUndefined();
  });

  it("put any item in events at or below the limit", () => {
    expect.hasAssertions();

    const details = check(
      property(someItems, aLimit, (items: readonly Item[], limit: number) => {
        for (const item of items) {
          const { texts, view } = itemPutAt(item, limit);

          expect(oversized(texts, limit)).toStrictEqual([]);
          expect(view).toMatchObject({ ok: true, value: { items: [item] } });
        }
      }),
      propertyTime,
    );

    expect(defaultReportMessage(details)).toBeUndefined();
  });
});

describe("a piece of a streaming answer, for any limit", () => {
  it("is appended in events at or below the limit, and joins into the text it was", () => {
    expect.hasAssertions();

    const details = check(
      property(anyText, aLimit, (text: string, limit: number) => {
        const { texts, view } = textAppendedAt(text, limit);

        expect(oversized(texts, limit)).toStrictEqual([]);
        expect(view).toMatchObject({ ok: true, value: { items: [{ text }] } });
      }),
      propertyTime,
    );

    expect(defaultReportMessage(details)).toBeUndefined();
  });

  it("is one event when it fits", () => {
    expect.hasAssertions();

    const events = textAppendedEvents(
      { itemId: "item-1", sequence: 7, sessionId: "session-1", text: "Hello." },
      smallestMessageLimit,
    );

    expect(events).toStrictEqual({
      ok: true,
      value: [
        {
          event: { itemId: "item-1", text: "Hello.", type: "textAppended" },
          kind: "event",
          sequence: 7,
          sessionId: "session-1",
        },
      ],
    });
  });
});

describe("the smallest limit", () => {
  // The longest id, of characters that take six bytes each in JSON (\u0000), the most any takes.
  const longestIdLength = 100;
  const longestId = "\u0000".repeat(longestIdLength);

  it("fit the largest envelope and a portion into the smallest limit", () => {
    expect.hasAssertions();

    const item: Item = {
      complete: true,
      itemId: longestId,
      position: Number.MAX_SAFE_INTEGER,
      text: "\u0000".repeat(smallestMessageLimit),
      type: "text",
    };

    const session = {
      items: [item],
      sequence: Number.MAX_SAFE_INTEGER,
      sessionId: longestId,
      state: "stopNotConfirmed",
    } as const;

    const { texts, view } = snapshotAt(longestId, session, smallestMessageLimit);

    expect(oversized(texts, smallestMessageLimit)).toStrictEqual([]);
    expect(view).toMatchObject({ ok: true, value: { items: [item] } });
  });

  it("refuse a limit below the smallest one", () => {
    expect.hasAssertions();

    const oneByte = 1;
    const belowTheSmallest = smallestMessageLimit - oneByte;

    expect(snapshotParts("attach-1", emptySession, belowTheSmallest)).toMatchObject({
      failure: { code: "limitTooSmall" },
      ok: false,
    });
  });
});
