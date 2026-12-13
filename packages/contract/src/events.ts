import { idSchema } from "./ids.ts";
import { sessionStateSchema } from "./session-state.ts";
import { sliceSchema } from "./items.ts";
import { z } from "zod";

/* The changes of one Session that the Host sends to every connection attached to it, each as one
   event with the next sequence number of that Session. */
const sessionEventSchema = z.discriminatedUnion("type", [
  // A Client keeps no state of its own that could disagree with this one (ADR 0014).
  z.strictObject({ state: sessionStateSchema, type: z.literal("stateChanged") }).readonly(),
  /* An item is new, or replaced as a whole. An item too large for one message comes as several
     itemPut events, one portion each, that follow one another with no other event of the
     Session between them. */
  z.strictObject({ slice: sliceSchema, type: z.literal("itemPut") }).readonly(),
  /* A piece of a streaming answer, appended to the text of its item. The Host passes each piece
     on at once, and may cut a long one into several. */
  z
    .strictObject({ itemId: idSchema, text: z.string(), type: z.literal("textAppended") })
    .readonly(),
]);

export { sessionEventSchema };
