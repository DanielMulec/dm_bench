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

// An object that JSON.parse could have made, and not an array, a Map or a Date.
const isPlainObject = (value: unknown): value is object => {
  if (!z.looseObject({}).safeParse(value).success) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
};

/* Checks every own key of every object, a key named "__proto__" too. Zod's own JSON schema
   builds a new object when it checks a record and drops such a key, unchecked; the input of a
   tool may hold one, and a Client must be shown it as it is. The contract's property test found
   this. */
const isJsonValue = (value: unknown): value is JsonValue => {
  if (jsonPrimitiveSchema.safeParse(value).success) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.every((member) => isJsonValue(member));
  }

  return isPlainObject(value) && Object.values(value).every((member) => isJsonValue(member));
};

// Checked as JSON, and kept as it came: nothing is copied, so no key is lost.
const jsonValueSchema = z.custom<JsonValue>((value) => isJsonValue(value));

export { jsonValueSchema };

export type { JsonValue };
