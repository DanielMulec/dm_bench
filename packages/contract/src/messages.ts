import { failureSchema } from "./failure.ts";
import { idSchema } from "./ids.ts";
import { jsonValueSchema } from "./json.ts";
import { methods } from "./methods.ts";
import { z } from "zod";

/* The five kinds of message. A Client sends a request or an attach; the Host sends a response,
   a snapshot or an event. One WebSocket text frame holds one message. Every object is strict:
   a field the contract does not know makes the message invalid. */

const requestSchema = z.discriminatedUnion("method", [
  z
    .strictObject({
      id: idSchema,
      kind: z.literal("request"),
      method: z.literal("startSession"),
      params: methods.startSession.params,
    })
    .readonly(),
]);

/* The value is checked again with the schema of the request's method, which only the side that
   sent the request knows (readResponseValue). A response without an id answers a message whose
   id the Host could not read. */
const responseSchema = z.discriminatedUnion("ok", [
  z
    .strictObject({
      id: idSchema,
      kind: z.literal("response"),
      ok: z.literal(true),
      value: jsonValueSchema,
    })
    .readonly(),
  z
    .strictObject({
      failure: failureSchema,
      id: idSchema.optional(),
      kind: z.literal("response"),
      ok: z.literal(false),
    })
    .readonly(),
]);

const clientMessageSchema = z.discriminatedUnion("kind", [requestSchema]);

const hostMessageSchema = z.discriminatedUnion("kind", [responseSchema]);

type ClientMessage = z.infer<typeof clientMessageSchema>;

type HostMessage = z.infer<typeof hostMessageSchema>;

type Response = z.infer<typeof responseSchema>;

export { clientMessageSchema, hostMessageSchema };

export type { ClientMessage, HostMessage, Response };
