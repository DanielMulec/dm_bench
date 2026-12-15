import type { Item, JsonValue } from "@dm-bench/contract";
import {
  MessageLimit,
  itemPutEvents,
  jsonValueSchema,
  largestJsonNesting,
  readHostMessage,
  writeMessage,
} from "@dm-bench/contract";
import { describe, expect, it } from "vitest";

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
const nestedAround = (bottom: JsonValue, levels: number): JsonValue => {
  let nested: JsonValue = bottom;

  for (let level = 0; level < levels; level += one) {
    nested = [nested];
  }

  return nested;
};

const firstIssue = 0;

// The words of the first issue of a value the schema refuses, or "accepted".
const verdictOn = (value: JsonValue): string => {
  const checked = jsonValueSchema.safeParse(value);

  return checked.success
    ? "accepted"
    : (checked.error.issues.at(firstIssue)?.message ?? "no words");
};

const tooDeep = "nested deeper than 1000 levels, too deep to show";

// The deepest a value may nest, as the contract names it.
const thousandLevels = 1000;

// A level more than the deepest allowed.
const oneLevelTooMany = largestJsonNesting + one;

// How far further down the test holds an object a second time.
const furtherDown = 600;

// The largest message a Host allows by default, 1 MiB.
const defaultLimit = 1_048_576;

const limitOf = (bytes: number): MessageLimit => {
  const limit = MessageLimit.read(bytes);

  if (!limit.ok) {
    throw new Error(limit.failure.message);
  }

  return limit.value;
};

// A permission request whose input is this value.
const requestWith = (input: JsonValue): Item => ({
  input,
  itemId: "item-1",
  position: 1,
  requestId: "request-1",
  status: "open",
  toolName: "Bash",
  type: "permissionRequest",
});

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

  it("refuses what JSON cannot hold", () => {
    expect.hasAssertions();

    const accepted = [
      jsonValueSchema.safeParse({ count: 10n }).success,
      jsonValueSchema.safeParse(Number.POSITIVE_INFINITY).success,
      jsonValueSchema.safeParse(new Date()).success,
      jsonValueSchema.safeParse(new Map()).success,
      jsonValueSchema.safeParse([Number.NaN]).success,
    ];

    expect(accepted).toStrictEqual([false, false, false, false, false]);
  });
});

describe("a JSON value, as deep as it nests", () => {
  it("is checked down to its bottom, as deep as it may nest", () => {
    expect.hasAssertions();

    const accepted = [
      verdictOn(nestedAround(one, largestJsonNesting)),
      verdictOn(nestedAround(Number.NaN, largestJsonNesting)),
    ];

    expect(accepted).toStrictEqual(["accepted", "is not JSON"]);
  });

  it("is refused when it nests deeper than 1000 levels, also 100,000 levels, with words that say so", () => {
    expect.hasAssertions();

    const tooMany = nestedAround(one, oneLevelTooMany);
    const farTooMany = nestedAround(one, deepNesting);

    expect([largestJsonNesting, verdictOn(tooMany), verdictOn(farTooMany)]).toStrictEqual([
      thousandLevels,
      tooDeep,
      tooDeep,
    ]);
  });

  it("nested as deep as it may, is written into an event of an item and read back by a Client", () => {
    expect.hasAssertions();

    const input = nestedAround({ bottom: true }, largestJsonNesting - one);
    const item = requestWith(input);

    const events = itemPutEvents(
      { item, sequence: 1, sessionId: "session-1" },
      limitOf(defaultLimit),
    );

    expect(events.map((event) => readHostMessage(writeMessage(event)).ok)).toStrictEqual([true]);
  });
});

// Two depths that fit on their own and nest too deep together, with the array between them.
const innerLevels = 600;

const outerLevels = 399;

describe("a JSON value that holds an array or object more than once", () => {
  it("refuses a value that holds itself, which JSON cannot hold, and says so", () => {
    expect.hasAssertions();

    const holder: JsonValue[] = [];

    holder.push(holder);

    expect(verdictOn(holder)).toBe("holds itself");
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

  it("counts an object held again further down with all its levels", () => {
    expect.hasAssertions();

    /* The last member is checked first: at the top, where it fits, as it does twice there; then
       it is held again 600 levels further down, where it does not. */
    const shared = nestedAround(one, largestJsonNesting - one);
    const fitsAtTheTop = [shared, shared];
    const tooDeepFurtherDown = [nestedAround(shared, furtherDown), shared];

    expect([verdictOn(fitsAtTheTop), verdictOn(tooDeepFurtherDown)]).toStrictEqual([
      "accepted",
      tooDeep,
    ]);
  });

  it("counts an array held again through one that holds it, with the levels of both", () => {
    expect.hasAssertions();

    /* Checked last member first: the inner array, 600 levels, at the top; then one that holds it,
       which counts it again from where it is met; then that one again 399 levels further down,
       which reaches 1,001 levels with the value itself, the holder and the inner array's own: one
       level past the limit, so that a check that left out any of them would accept it (with 398
       levels further down the value is accepted). Open Code Review's O35 found that no test held
       this. */
    const inner = nestedAround(one, innerLevels);
    const holder = [inner];
    const value = [nestedAround(holder, outerLevels), holder, inner];

    expect(verdictOn(value)).toBe(tooDeep);
  });

  it("lists the members of an array that is held many times only once", () => {
    expect.hasAssertions();

    const { listings, value } = sharedTwiceOnEachLevel();

    const accepted = jsonValueSchema.safeParse(value).success;

    expect([accepted, listings()]).toStrictEqual([true, sharedLevels]);
  });
});
