import type { ClientMessage, HostMessage, Response } from "./messages.ts";
import type { Failure, Result } from "./failure.ts";
import type { FailureCode, MethodName, Value } from "./methods.ts";
import { clientMessageSchema, hostMessageSchema } from "./messages.ts";
import { largestFailureMessageLength, protocolFailureCodes } from "./failure.ts";
import { idSchema } from "./ids.ts";
import { methods } from "./methods.ts";
import { z } from "zod";

/* Why a message was refused, and its id when one could be read, so that the Host can answer
   the request it refuses. */
interface Refusal {
  readonly failure: Failure<"invalidMessage">;
  readonly id?: string;
}

type Reading<Message> =
  | { readonly ok: true; readonly value: Message }
  | { readonly ok: false; readonly refusal: Refusal };

const firstCharacter = 0;

const readableIdSchema = z.looseObject({ id: idSchema });

const refusalFor = (reason: string): Refusal => ({
  failure: {
    code: "invalidMessage",
    message: reason.slice(firstCharacter, largestFailureMessageLength),
  },
});

/* Reads the text of a frame with the schema of one side. A refused message
   keeps its id when one can be read, so that the Host can answer the request it refuses. */
const readWith =
  <Schema extends z.ZodType>(schema: Schema) =>
  (text: string): Reading<z.infer<Schema>> => {
    try {
      const json: unknown = JSON.parse(text);
      const message = schema.safeParse(json);

      if (message.success) {
        return { ok: true, value: message.data };
      }

      const refusal = refusalFor(z.prettifyError(message.error));
      const readableId = readableIdSchema.safeParse(json);

      return {
        ok: false,
        refusal: readableId.success ? { ...refusal, id: readableId.data.id } : refusal,
      };
    } catch {
      return { ok: false, refusal: refusalFor("The frame is not JSON.") };
    }
  };

// The Host's side: the text of a frame from a Client, read as a request or an attach.
const readClientMessage = readWith(clientMessageSchema);

// The Client's side: the text of a frame from the Host, read as a response, a snapshot or an event.
const readHostMessage = readWith(hostMessageSchema);

/* The method map seen one method at a time, so that the compiler knows that the schema it picks
   for a method checks that method's value. */
type MethodsByName = {
  readonly [Method in MethodName]: {
    readonly failures: readonly FailureCode<Method>[];
    readonly value: z.ZodType<Value<Method>>;
  };
};

const methodsByName: MethodsByName = methods;

const isFailureCodeOf = <Method extends MethodName>(
  method: Method,
  code: string,
): code is FailureCode<Method> =>
  [...methodsByName[method].failures, ...protocolFailureCodes].some((known) => known === code);

/* The second step of reading a response, on the side that sent the request: its value, or its
   failure's code, must be the ones the request's method declares. */
const readResponseValue = <Method extends MethodName>(
  method: Method,
  response: Response,
): Result<Value<Method>, FailureCode<Method>> => {
  if (!response.ok) {
    const { code, message } = response.failure;

    return isFailureCodeOf(method, code)
      ? { failure: { code, message }, ok: false }
      : { ...refusalFor(`The method ${method} has no failure ${code}.`), ok: false };
  }

  const value = methodsByName[method].value.safeParse(response.value);

  return value.success
    ? { ok: true, value: value.data }
    : { ...refusalFor(z.prettifyError(value.error)), ok: false };
};

// The text of a message, as one frame holds it.
const writeMessage = (message: ClientMessage | HostMessage): string => JSON.stringify(message);

// The Host's answer to a message it refused.
const writeRefusal = (refusal: Refusal): string =>
  writeMessage({ ...refusal, kind: "response", ok: false });

export { readClientMessage, readHostMessage, readResponseValue, writeMessage, writeRefusal };

export type { Reading, Refusal };
