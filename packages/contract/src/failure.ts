import { z } from "zod";

const largestFailureMessageLength = 500;

// A failure's code is one word of a closed list, such as "unknownSession".
const largestFailureCodeLength = 100;

/* Failures that any request and any attach can meet, besides the ones its method names. Once its
   stop has begun, the Host answers hostStopping to every valid request and attach; an invalid
   message or an id still open gets invalidMessage as before. */
const protocolFailureCodes = ["invalidMessage", "internalError", "hostStopping"] as const;

/* A failure as it travels: a code from a closed list, and plain words for a person. The code
   list is the method's own plus the protocol's failures; the reader of a response checks which. */
const failureSchema = z
  .strictObject({
    code: z.string().nonempty().max(largestFailureCodeLength),
    message: z.string().max(largestFailureMessageLength),
  })
  .readonly();

interface Failure<Code extends string> {
  readonly code: Code;
  readonly message: string;
}

// Everything in the contract that can fail returns this, and nothing in the contract throws.
type Result<Value, Code extends string> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly failure: Failure<Code> };

type ProtocolFailureCode = (typeof protocolFailureCodes)[number];

export { failureSchema, largestFailureMessageLength, protocolFailureCodes };

export type { Failure, ProtocolFailureCode, Result };
