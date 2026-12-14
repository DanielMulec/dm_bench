import { idSchema } from "./ids.ts";
import { jsonValueSchema } from "./json.ts";
import { promptSchema } from "./prompt.ts";
import { z } from "zod";

/* What a Client is shown of a conversation, as items. The Host translates Claude Code's
   messages into them (ADR 0011); none of Claude Code's own message shapes is here. Each item has
   the id the Host gave it and its position in the conversation, so that the order in which
   items arrive does not matter. An item that changes is put again as a whole, under its id. */

const itemFields = { itemId: idSchema, position: z.number().int().nonnegative() };

// The prompt is kept as the list of blocks it was sent as, so that an image is shown later too.
const promptItemSchema = z
  .strictObject({ ...itemFields, content: promptSchema, type: z.literal("prompt") })
  .readonly();

// Claude's answer as text; `complete` is false while it still streams.
const textItemSchema = z
  .strictObject({ ...itemFields, complete: z.boolean(), text: z.string(), type: z.literal("text") })
  .readonly();

// The name of the tool a permission request is for, as Claude Code names it.
const toolNameSchema = z.string().nonempty();

/* A request for permission, and what became of it. A Client asks the user while it is open, and
   answers with `answerPermission`. A withdrawn request is not shown (ADR 0012). The input is the
   tool's input as JSON, which a generic card shows as it is. */
const permissionRequestItemSchema = z
  .strictObject({
    ...itemFields,
    input: jsonValueSchema,
    requestId: idSchema,
    status: z.enum(["open", "allowed", "denied", "withdrawn"]),
    toolName: toolNameSchema,
    type: z.literal("permissionRequest"),
  })
  .readonly();

// A failure of the Harness or of the Host, shown plainly in the conversation.
const failureItemSchema = z
  .strictObject({ ...itemFields, message: z.string().nonempty(), type: z.literal("failure") })
  .readonly();

const itemSchema = z.discriminatedUnion("type", [
  promptItemSchema,
  textItemSchema,
  permissionRequestItemSchema,
  failureItemSchema,
]);

/* How an item travels. A slice is a whole item, or a portion of one item that is too large for
   the room left in one message. The portions of one item are numbered from 1 and come in order
   and one after the other: as consecutive events of its Session, or as consecutive slices across
   snapshot parts, and the sequence of a snapshot never lies between them. Joined, their texts are
   the item's JSON text. */
const sliceSchema = z.union([
  z.strictObject({ item: itemSchema }).readonly(),
  z
    .strictObject({
      itemId: idSchema,
      last: z.boolean(),
      portion: z.number().int().positive(),
      text: z.string(),
    })
    .readonly(),
]);

type Item = z.infer<typeof itemSchema>;

type Slice = z.infer<typeof sliceSchema>;

export { itemSchema, sliceSchema, toolNameSchema };

export type { Item, Slice };
