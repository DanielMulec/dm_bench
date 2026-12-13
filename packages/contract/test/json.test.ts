import { describe, expect, it } from "vitest";
import { jsonValueSchema } from "@dm-bench/contract";

/* Whether the schema accepts an object with an own key named "__proto__", as JSON.parse makes
   it, that holds this value. */
const acceptedUnderProtoKey = (value: number | (() => number)): boolean => {
  const holder = {};

  Object.defineProperty(holder, "__proto__", { enumerable: true, value });

  return jsonValueSchema.safeParse(holder).success;
};

const one = 1;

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
      jsonValueSchema.safeParse(Number.POSITIVE_INFINITY).success,
      jsonValueSchema.safeParse(new Date()).success,
      jsonValueSchema.safeParse(new Map()).success,
      jsonValueSchema.safeParse([Number.NaN]).success,
    ];

    expect(accepted).toStrictEqual([false, false, false, false]);
  });
});
