import { failureSchema } from "./failure.ts";
import { idSchema } from "./ids.ts";
import { jsonValueSchema } from "./json.ts";
import { methods } from "./methods.ts";
import { sessionEventSchema } from "./events.ts";
import { sessionStateSchema } from "./session-state.ts";
import { sliceSchema } from "./items.ts";
import { z } from "zod";

/* The five kinds of message. A Client sends a request or an attach; the Host sends a response,
   a snapshot or an event. One WebSocket text frame holds one message. Every object is strict:
   a field the contract does not know makes the message invalid. */

const requestFields = { id: idSchema, kind: z.literal("request") };

// A request names a method and gets exactly one response with the same id.
const requestSchema = z.discriminatedUnion("method", [
  z
    .strictObject({
      ...requestFields,
      method: z.literal("addProject"),
      params: methods.addProject.params,
    })
    .readonly(),
  z
    .strictObject({
      ...requestFields,
      method: z.literal("answerPermission"),
      params: methods.answerPermission.params,
    })
    .readonly(),
  z
    .strictObject({
      ...requestFields,
      method: z.literal("sendPrompt"),
      params: methods.sendPrompt.params,
    })
    .readonly(),
  z
    .strictObject({
      ...requestFields,
      method: z.literal("startSession"),
      params: methods.startSession.params,
    })
    .readonly(),
  z
    .strictObject({
      ...requestFields,
      method: z.literal("stopTurn"),
      params: methods.stopTurn.params,
    })
    .readonly(),
]);

/* The value is checked again with the schema of the request's method, which only the side that
   sent the request knows (readResponseValue). A response without an id answers a message whose
   id the Host could not read, or could not use because a request or attach with that id is still
   open on the connection. Both are refusals, so such a response fails with invalidMessage and no
   other code. A failed attach is answered by a response too. */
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
    .refine((response) => "id" in response || response.failure.code === "invalidMessage", {
      error:
        "A response without an id answers a refused message, so its failure is invalidMessage.",
      path: ["failure", "code"],
    })
    .readonly(),
]);

/* "Bring me up to date on this Session, and keep me up to date." The Host answers with the
   Session's snapshot, then sends the Session's events on this connection. Attaching again gives
   a new snapshot. A connection that closes is detached from every Session. */
const attachSchema = z
  .strictObject({ id: idSchema, kind: z.literal("attach"), sessionId: idSchema })
  .readonly();

// The ways an attach can fail, besides the protocol failures any message can meet.
const attachFailureCodes = ["unknownSession"] as const;

const snapshotPartFields = {
  id: idSchema,
  kind: z.literal("snapshot"),
  part: z.number().int().positive(),
  sessionId: idSchema,
  slices: z.array(sliceSchema).readonly(),
};

/* The Session as it is now, in parts numbered from 1, each with the attach's id. The last part
   says so, and carries the Session's state and the sequence number of the last event the
   snapshot holds. No event of the Session comes on the connection before the last part; the
   events after it go on from the next sequence number. */
const snapshotSchema = z.discriminatedUnion("last", [
  z.strictObject({ ...snapshotPartFields, last: z.literal(false) }).readonly(),
  z
    .strictObject({
      ...snapshotPartFields,
      last: z.literal(true),
      sequence: z.number().int().nonnegative(),
      state: sessionStateSchema,
    })
    .readonly(),
]);

/* One change of one Session. The sequence counts the Session's events from 1, one more each
   time, with no gap and no repeat. */
const eventSchema = z
  .strictObject({
    event: sessionEventSchema,
    kind: z.literal("event"),
    sequence: z.number().int().positive(),
    sessionId: idSchema,
  })
  .readonly();

const clientMessageSchema = z.discriminatedUnion("kind", [requestSchema, attachSchema]);

const hostMessageSchema = z.discriminatedUnion("kind", [
  responseSchema,
  snapshotSchema,
  eventSchema,
]);

type ClientMessage = z.infer<typeof clientMessageSchema>;

type HostMessage = z.infer<typeof hostMessageSchema>;

type Response = z.infer<typeof responseSchema>;

type Snapshot = z.infer<typeof snapshotSchema>;

type Event = z.infer<typeof eventSchema>;

type AttachFailureCode = (typeof attachFailureCodes)[number];

export { attachFailureCodes, clientMessageSchema, hostMessageSchema };

export type { AttachFailureCode, ClientMessage, Event, HostMessage, Response, Snapshot };
