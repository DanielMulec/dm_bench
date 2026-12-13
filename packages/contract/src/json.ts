import { z } from "zod";

// A JSON value whose meaning the contract leaves to the reader, such as the input of a tool.
type JsonValue =
  | boolean
  | number
  | string
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/* Checked with Zod's own JSON schema, and kept as it came. Zod builds a new object when it
   checks a record, and drops a key named "__proto__" from it; the input of a tool may hold one,
   and a Client must be shown it as it is. The contract's property test found this. */
const jsonValueSchema = z.custom<JsonValue>((value) => z.json().safeParse(value).success);

export { jsonValueSchema };

export type { JsonValue };
