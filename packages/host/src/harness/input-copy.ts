import { largestJsonNesting, largestJsonText, largestJsonValues } from "@dm-bench/contract";
import type { JsonValue } from "@dm-bench/contract";
import { describe } from "#host/described.ts";
import { z } from "zod";

/* The Host's own copy of the input of a permission request, made by one walk before the contract
   checks it. The copy shares nothing, neither with what the Harness handed over nor within
   itself: an array or object held several times is copied each time, as it would be written out.
   So the walk counts what the copy will cost when it is written, its values and the characters of
   its texts and keys, and gives up as soon as that is more than the contract allows; then nothing
   more is read. An array is copied index by index over its length, as JSON.stringify writes it,
   also an index that is not enumerable; a hole is refused as not JSON. An object is
   copied by its own enumerable keys, `__proto__` among them, as a plain object of its own, also
   one of a class or one with a prototype of its own. Each part is read once; an index the array
   does not hold is read through its prototype, as JSON.stringify reads it.

   Nothing of the input that the walk does not copy goes into the copy. In its place the copy
   holds a value of the Host's own that the contract's check refuses in the words it would give
   the input: undefined for what is no array and no plain object (a Date, a Map, a function, an
   object that names its kind with Symbol.toStringTag), an array that holds itself for an array or
   object met again inside itself, and an empty array one level deeper than the contract allows.
   The walk calls itself for each level, at most one level more than the contract allows. Its
   work grows with the input as it is written out, and stops at the limits; an object's keys are
   listed in full before they are counted. */

const tooLarge = `too large to show: written out, it holds more than ${largestJsonValues} values or ${largestJsonText} characters`;

const plainTag = "[object Object]";

// The value as JavaScript names its kind: an object of a class is named as an object is.
const tagOf = (value: Readonly<object>): string => Object.prototype.toString.call(value);

const aValue = 1;

// Where nothing is, which gives undefined when it is read.
const nowhere: { readonly held?: Held } = Object.freeze({});

// What the copy holds where the input holds what is no array and no plain object; the check refuses it.
const notJson = nowhere.held;

const none = 0;

const textSchema = z.string();

/* A part of the input as it is held: an array whose index holds nothing gives undefined, which
   the check refuses, as it refuses an array with a hole. */
type Held =
  | boolean
  | number
  | string
  | null
  | undefined
  | readonly Held[]
  | { readonly [key: string]: Held };

type Members = Exclude<Held, boolean | number | string | null | undefined>;

type Copied =
  | { readonly ok: false; readonly threw: boolean; readonly why: string }
  | { readonly ok: true; readonly value: Held };

/* What the copy holds where the input holds itself: an array of the Host's own that holds itself,
   which the check refuses as the input would be refused, and which holds nothing of the input. */
const holdingItself = (): Held => {
  const loop: Held[] = [];

  loop.push(loop);

  return loop;
};

// An array or an object: a value that has members.
const hasMembers = (value: Held): value is Members => Object(value) === value;

// Array.isArray, which does not tell a readonly array apart by itself.
const isList = (value: Members): value is readonly Held[] => Array.isArray(value);

class InputCopy {
  // The arrays and objects whose members are being copied.
  readonly #open = new Set<Held>();

  #text = none;

  #values = none;

  // The copy, or why there is none.
  public of(input: Held): Copied {
    const value = this.#copy(input, aValue);

    return this.#over() ? { ok: false, threw: false, why: tooLarge } : { ok: true, value };
  }

  #copy(value: Held, level: number): Held {
    this.#values += aValue;

    if (!hasMembers(value)) {
      this.#text += textSchema.safeParse(value).data?.length ?? none;

      return value;
    }

    if (this.#over() || level > largestJsonNesting) {
      return [];
    }

    return this.#open.has(value) ? holdingItself() : this.#members(value, level);
  }

  // The members of an array or object, copied while it is open.
  #members(value: Members, level: number): Held {
    this.#open.add(value);

    const copy = isList(value) ? this.#array(value, level) : this.#object(value, level);

    this.#open.delete(value);

    return copy;
  }

  /* Each index of an array, over its length. Every index is at least
     one value when written, so an array longer than what is left is not read at all. */
  #array(array: readonly Held[], level: number): Held {
    const copy: Held[] = [];

    this.#values += array.length;

    for (let index = none; index < array.length && !this.#over(); index += aValue) {
      this.#values -= aValue;
      copy.push(this.#copy(array[index], level + aValue));
    }

    return copy;
  }

  // An object's own enumerable keys and their values, or the value itself when it is no plain object.
  #object(value: Readonly<Record<string, Held>>, level: number): Held {
    if (Symbol.toStringTag in value || tagOf(value) !== plainTag) {
      return notJson;
    }

    const entries: [string, Held][] = [];

    for (const key of Object.keys(value)) {
      if (this.#over()) {
        break;
      }

      this.#text += key.length;
      entries.push([key, this.#copy(value[key], level + aValue)]);
    }

    return Object.fromEntries(entries);
  }

  #over(): boolean {
    return this.#values > largestJsonValues || this.#text > largestJsonText;
  }
}

// The copy; a part of the input that throws when it is read fails it, with what was thrown.
const inputCopy = (input: JsonValue): Copied => {
  try {
    return new InputCopy().of(input);
  } catch (error) {
    return { ok: false, threw: true, why: `reading it failed: ${describe(error)}` };
  }
};

export { inputCopy };
