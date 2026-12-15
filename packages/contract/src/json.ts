import { z } from "zod";

// A JSON value whose meaning the contract leaves to the reader, such as the input of a tool.
type JsonValue =
  | boolean
  | number
  | string
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

const jsonPrimitiveSchema = z.union([z.boolean(), z.number(), z.string(), z.null()]);

const noValue = 0;

/* The schema of any object but an array is built once: the check asks it of every value that is
   not an array, and building a schema costs far more than using one. */
const anyObject = z.looseObject({});

// An object that JSON.parse could have made, and not an array, a Map or a Date.
const isPlainObject = (value: unknown): value is object => {
  if (!anyObject.safeParse(value).success) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
};

// An array, or an object that JSON.parse could have made.
const isArrayOrObject = (value: unknown): value is object =>
  Array.isArray(value) || isPlainObject(value);

// The index of the last entry of a list.
const last = -1;

const one = 1;

/* The deepest a JSON value may nest: arrays and objects inside each other, this many levels.
   JSON itself sets no limit, and JSON.parse reads far deeper than JSON.stringify can write back:
   on the pinned Node (24.23.0) JSON.parse read 8,000 levels and 1,000,000 levels, while
   JSON.stringify threw "Maximum call stack size exceeded" above 6,183 levels from the top of the
   stack, above 4,883 with 1,000 calls of other code above it, and above 4,317 with 4,000. In
   the Host's own steps, where it writes an item into a frame, 22 to 29 calls are above it and it
   wrote 5,948 levels. A frame holds a value at most six levels below its own top. So a value of
   this many levels is written with a margin of four to six times, and 1,000 levels are about 6 KB
   of text, far above any tool's input. Both sides refuse a deeper value, so that each side can
   write what it read. */
const largestJsonNesting = 1000;

/* The most a JSON value may hold, counted as it is written out: this many values, and this many
   characters of its texts and keys together. A value held in memory may hold the same array or
   object many times (see the check below); written out, each time costs again, so a small value
   in memory can be far too large to write. The limits are first values, chosen by measuring the
   Host's reading and writing of a permission request's input (docs/checks.md). */
const largestJsonValues = 10_000;

const largestJsonText = 1_048_576;

// Why a value is not JSON, in words a person can read.
const holdsItself = "holds itself";

const notJson = "is not JSON";

const tooDeep = `nested deeper than ${largestJsonNesting} levels, too deep to show`;

// The check found nothing against the value so far.
const fine = "";

type Verdict = typeof fine | typeof holdsItself | typeof notJson | typeof tooDeep;

/* An array or object whose members are being checked: its level, the deepest level that any array
   or object in it reaches so far, and the length the list of values still to check has again when
   all of its members are checked. The value itself is level 1. */
interface Walk {
  readonly arrayOrObject: object;
  readonly deepest: number;
  readonly end: number;
  readonly level: number;
}

// How the check marks an array or object: not met yet, or open while its members are checked.
const notWalked = 0;

const stillOpen = -1;

/* One check of one value. It checks every own key of every object, a key named "__proto__" too.
   Zod's own JSON schema builds a new object when it checks a record and drops such a key,
   unchecked; the input of a tool may hold one, and a Client must be shown it as it is. The
   contract's property test found this.

   The values still to check wait in a list, and the check does not call itself for each level,
   so that it refuses a value that nests too deep instead of running out of stack itself. A value
   built in memory, such as the input of a tool from a Harness, may hold the same array or object
   more than once. That is JSON, and JSON.stringify writes it out in full each time; the check
   walks each array and object once, so its work grows with the value as it is in memory, not as
   it is written out. It keeps how many levels each walked one nests, so that one held again
   further down still counts with all its levels. An array or object met again while its own
   members are still being checked holds itself, directly or through others: that is no JSON, and
   JSON.stringify throws on it. */
class JsonCheck {
  // The values still to check; the next one is the last.
  readonly #toCheck: unknown[] = [];

  #verdict: Verdict = fine;

  // Each array and object met: stillOpen while its members are checked, then how many levels it nests.
  readonly #walked = new Map<unknown, number>();

  // The open arrays and objects, the outermost first: those that hold the next value to check.
  readonly #walks: Walk[] = [];

  // Why the value checked last is not JSON.
  public get why(): string {
    return this.#verdict;
  }

  public isJsonValue(value: unknown): value is JsonValue {
    this.#toCheck.push(value);

    while (this.#verdict === fine && this.#toCheck.length > noValue) {
      this.#verdict = this.#checkNext();
      this.#endFinishedWalks();
    }

    return this.#verdict === fine;
  }

  /* Takes the next value from the list, and says what is against the whole being JSON. An array
     or object met again is not walked again: one that is checked counts with its levels from
     where it is met now, and one that is still open holds itself. */
  #checkNext(): Verdict {
    const next = this.#toCheck.pop();
    const level = this.#walks.length + one;
    const levels = this.#walked.get(next) ?? notWalked;

    if (levels === stillOpen) {
      return holdsItself;
    }

    if (levels !== notWalked) {
      return this.#reach(level + levels - one);
    }

    if (isArrayOrObject(next)) {
      return this.#begin({ arrayOrObject: next, deepest: level, end: this.#toCheck.length, level });
    }

    return jsonPrimitiveSchema.safeParse(next).success ? fine : notJson;
  }

  // Begins to walk an array or object at its level: its members are checked next.
  #begin(walk: Walk): Verdict {
    if (walk.level > largestJsonNesting) {
      return tooDeep;
    }

    this.#walked.set(walk.arrayOrObject, stillOpen);
    this.#walks.push(walk);

    for (const member of Object.values(walk.arrayOrObject)) {
      this.#toCheck.push(member);
    }

    return fine;
  }

  // The open arrays and objects reach down to this level, which may be too deep.
  #reach(level: number): Verdict {
    const inner = this.#walks.at(last);

    if (level > largestJsonNesting) {
      return tooDeep;
    }

    if (inner && level > inner.deepest) {
      this.#walks[this.#walks.length + last] = { ...inner, deepest: level };
    }

    return fine;
  }

  /* An array or object whose members are all checked is checked, and no longer open; the one that
     holds it reaches as deep as it does. */
  #endFinishedWalks(): void {
    let walk = this.#walks.at(last);

    while (walk?.end === this.#toCheck.length) {
      this.#walked.set(walk.arrayOrObject, walk.deepest - walk.level + one);
      this.#walks.pop();
      this.#reach(walk.deepest);
      walk = this.#walks.at(last);
    }
  }
}

// What the check needs of Zod's context: a way to add an issue in words of its own.
interface Issues {
  readonly addIssue: (issue: { readonly code: "custom"; readonly message: string }) => void;
}

/* Checked as JSON, and kept as it came: nothing is copied, so no key is lost. A value that is not
   JSON is refused with the reason in its issue's words. */
const jsonValueSchema = z.custom<JsonValue>().superRefine((value, issues: Issues) => {
  const check = new JsonCheck();

  if (!check.isJsonValue(value)) {
    issues.addIssue({ code: "custom", message: check.why });
  }
});

export { jsonValueSchema, largestJsonNesting, largestJsonText, largestJsonValues };

export type { JsonValue };
