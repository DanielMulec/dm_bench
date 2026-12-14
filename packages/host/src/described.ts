import { largestFailureMessageLength } from "@dm-bench/contract";
import { z } from "zod";

const textSchema = z.string();

const notAnError = "Something that is not an Error was thrown";

/* What a thrown value is called that cannot be put in words: one whose every look throws (a
   revoked Proxy, an Error whose message throws when it is read), or an Error whose message is no
   text. */
const undescribable = "Something was thrown that cannot be described.";

// JSON.stringify never gives an empty text, so an empty one says that there is none.
const noJsonText = "";

const start = 0;

/* The JSON text of a thrown value, if it has one. A value that holds itself, or a BigInt, makes
   JSON.stringify throw, and a function or undefined has no JSON text: then there is none. */
const jsonTextOf = (cause: unknown): string => {
  try {
    return textSchema.safeParse(JSON.stringify(cause)).data ?? noJsonText;
  } catch {
    return noJsonText;
  }
};

const wordsOf = (cause: unknown): string => {
  // An Error whose message is no text cannot be described: the parse throws.
  if (cause instanceof Error) {
    return textSchema.parse(cause.message);
  }

  const text = textSchema.safeParse(cause);

  if (text.success) {
    return text.data;
  }

  const json = jsonTextOf(cause);

  return json === noJsonText
    ? `${notAnError}.`
    : `${notAnError}: ${json}`.slice(start, largestFailureMessageLength);
};

/* Plain words for whatever was thrown: an Error's message, a thrown text, or a note that it was
   neither, with the value's JSON text when it has one, cut to the length of a failure's words.
   The places that catch what other code throws report it with these words, so describing must
   never fail itself: a value that throws when it is looked at (a revoked Proxy, an Error whose
   message throws when it is read) is described as one that cannot be described. Describing costs one JSON.stringify of
   the thrown value. */
const describe = (cause: unknown): string => {
  try {
    return wordsOf(cause);
  } catch {
    return undescribable;
  }
};

export { describe };
