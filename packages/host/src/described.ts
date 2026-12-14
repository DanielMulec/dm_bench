import { z } from "zod";

const textSchema = z.string();

/* Plain words for whatever was thrown: an Error's message, a thrown text, or a note that it was
   neither. The places that catch what other code throws report it with these words. */
const describe = (cause: unknown): string => {
  if (cause instanceof Error) {
    return cause.message;
  }

  return textSchema.safeParse(cause).data ?? "Something that is not an Error was thrown.";
};

export { describe };
