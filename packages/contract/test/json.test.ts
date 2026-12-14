import { describe, expect, it } from "vitest";
import type { JsonValue } from "@dm-bench/contract";
import { jsonValueSchema } from "@dm-bench/contract";

/* Whether the schema accepts an object with an own key named "__proto__", as JSON.parse makes
   it, that holds this value. */
const acceptedUnderProtoKey = (value: number | (() => number)): boolean => {
  const holder = {};

  Object.defineProperty(holder, "__proto__", { enumerable: true, value });

  return jsonValueSchema.safeParse(holder).success;
};

const one = 1;

// Deeper than a check that calls itself once for each level can go before the stack runs out.
const deepNesting = 100_000;

// The value at the bottom of arrays inside arrays, this many levels deep.
const nestedAround = (bottom: number): JsonValue => {
  let nested: JsonValue = bottom;

  for (let level = 0; level < deepNesting; level += one) {
    nested = [nested];
  }

  return nested;
};

// Levels of arrays, each of which holds the level below twice: written out, 2^20 numbers.
const sharedLevels = 20;

// A value, and how many times the check has listed the members of one of its arrays.
interface Counted {
  readonly listings: () => number;
  readonly value: JsonValue;
}

/* Arrays that each hold the level below twice. JSON.stringify writes such a value out in full; in
   memory it is 20 arrays. Each array counts how often its keys are listed, which is how the check
   reads the members of an array. */
const sharedTwiceOnEachLevel = (): Counted => {
  let listings = 0;

  // The pair as it is, behind a stand-in that counts each listing of its keys.
  const counted = (pair: readonly JsonValue[]): JsonValue =>
    new Proxy(pair, {
      ownKeys: (): (string | symbol)[] => {
        listings += one;

        return Reflect.ownKeys(pair);
      },
    });

  let level: JsonValue = one;

  for (let made = 0; made < sharedLevels; made += one) {
    level = counted([level, level]);
  }

  return { listings: () => listings, value: level };
};

describe("a JSON value, such as the input of a tool", () => {
  it("keeps a key named __proto__ as it came", () => {
    expect.hasAssertions();

    const parsed = jsonValueSchema.parse(JSON.parse('{"__proto__":{"inner":[null,-1.5]},"b":2}'));

    expect(JSON.stringify(parsed)).toBe('{"__proto__":{"inner":[null,-1.5]},"b":2}');
  });

  it("checks the value under a key named __proto__ too", () => {
    expect.hasAssertions();

    expect([acceptedUnderProtoKey(() => one), acceptedUnderProtoKey(Number.NaN)]).toStrictEqual([
      false,
      false,
    ]);
  });

  it("is checked down to its bottom, however deep it nests", () => {
    expect.hasAssertions();

    const accepted = [
      jsonValueSchema.safeParse(nestedAround(one)).success,
      jsonValueSchema.safeParse(nestedAround(Number.NaN)).success,
    ];

    expect(accepted).toStrictEqual([true, false]);
  });

  it("refuses what JSON cannot hold", () => {
    expect.hasAssertions();

    const accepted = [
      jsonValueSchema.safeParse(Number.POSITIVE_INFINITY).success,
      jsonValueSchema.safeParse(new Date()).success,
      jsonValueSchema.safeParse(new Map()).success,
      jsonValueSchema.safeParse([Number.NaN]).success,
    ];

    expect(accepted).toStrictEqual([false, false, false, false]);
  });
});

describe("a JSON value that holds an array or object more than once", () => {
  it("refuses a value that holds itself, which JSON cannot hold", () => {
    expect.hasAssertions();

    const holder: JsonValue[] = [];

    holder.push(holder);

    expect(jsonValueSchema.safeParse(holder).success).toBe(false);
  });

  it("refuses a value that holds itself through another, which JSON cannot hold", () => {
    expect.hasAssertions();

    const first: Record<string, JsonValue> = {};
    const second = { first };

    first["second"] = second;

    expect(jsonValueSchema.safeParse(first).success).toBe(false);
  });

  it("accepts a value that holds the same object twice, also at different depths", () => {
    expect.hasAssertions();

    const shared = { count: one };

    const accepted = [
      jsonValueSchema.safeParse({ first: shared, second: shared }).success,
      jsonValueSchema.safeParse([shared, [[shared]], { deeper: [shared] }]).success,
    ];

    expect(accepted).toStrictEqual([true, true]);
  });

  it("lists the members of an array that is held many times only once", () => {
    expect.hasAssertions();

    const { listings, value } = sharedTwiceOnEachLevel();

    const accepted = jsonValueSchema.safeParse(value).success;

    expect([accepted, listings()]).toStrictEqual([true, sharedLevels]);
  });
});
