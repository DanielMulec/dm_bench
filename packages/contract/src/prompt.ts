import { z } from "zod";

/* A prompt is a list of content blocks, so that an image is one more kind of block later and not
   a change of the prompt (spec, "A prompt is a list of content blocks"). */
const textBlockSchema = z
  .strictObject({ text: z.string().nonempty(), type: z.literal("text") })
  .readonly();

const contentBlockSchema = z.discriminatedUnion("type", [textBlockSchema]);

const promptSchema = z.array(contentBlockSchema).nonempty().readonly();

export { promptSchema };
