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

// An object that JSON.parse could have made, and not an array, a Map or a Date.
const isPlainObject = (value: unknown): value is object => {
  if (!z.looseObject({}).safeParse(value).success) {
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

/* An array or object whose members are being checked, and the length the list of values still to
   check has again when all of them are. */
interface Walk {
  readonly arrayOrObject: object;
  readonly end: number;
}

/* One check of one value. It checks every own key of every object, a key named "__proto__" too.
   Zod's own JSON schema builds a new object when it checks a record and drops such a key,
   unchecked; the input of a tool may hold one, and a Client must be shown it as it is. The
   contract's property test found this.

   The values still to check wait in a list, and the check does not call itself for each level:
   JSON sets no limit on nesting, and JSON.parse reads a frame nested deeper than the call stack
   goes. A value built in memory, such as the input of a tool from a Harness, may hold the same
   array or object more than once. That is JSON, and JSON.stringify writes it out in full each
   time; the check walks each array and object once, so its work grows with the value as it is in
   memory, not as it is written out. An array or object met again while its own members are still
   being checked holds itself, directly or through others: that is no JSON, and JSON.stringify
   throws on it. */
class JsonCheck {
  // The values still to check; the next one is the last.
  readonly #toCheck: unknown[] = [];

  // Each array and object met: "open" while its members are being checked, then "checked".
  readonly #walked = new Map<unknown, "checked" | "open">();

  // The open arrays and objects, the outermost first.
  readonly #walks: Walk[] = [];

  public isJsonValue(value: unknown): value is JsonValue {
    this.#toCheck.push(value);

    while (this.#toCheck.length > noValue) {
      if (!this.#checkNext()) {
        return false;
      }

      this.#endFinishedWalks();
    }

    return true;
  }

  /* Takes the next value from the list, and says whether the whole can still be JSON. An array or
     object met again is not walked again: one that is checked is fine, and one that is still open
     holds itself. */
  #checkNext(): boolean {
    const next = this.#toCheck.pop();

    if (this.#walked.has(next)) {
      return this.#walked.get(next) === "checked";
    }

    if (!isArrayOrObject(next)) {
      return jsonPrimitiveSchema.safeParse(next).success;
    }

    this.#walked.set(next, "open");
    this.#walks.push({ arrayOrObject: next, end: this.#toCheck.length });

    for (const member of Object.values(next)) {
      this.#toCheck.push(member);
    }

    return true;
  }

  // An array or object whose members are all checked is checked, and no longer open.
  #endFinishedWalks(): void {
    let walk = this.#walks.at(last);

    while (walk?.end === this.#toCheck.length) {
      this.#walked.set(walk.arrayOrObject, "checked");
      this.#walks.pop();
      walk = this.#walks.at(last);
    }
  }
}

// Checked as JSON, and kept as it came: nothing is copied, so no key is lost.
const jsonValueSchema = z.custom<JsonValue>((value) => new JsonCheck().isJsonValue(value));

export { jsonValueSchema };

export type { JsonValue };
