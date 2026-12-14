import type { Result } from "./failure.ts";

/* The largest size of a message as the contract can cut to it. Only this class makes one, from a
   number it has checked, so that a function that takes one never meets a limit too small. */

/* The smallest limit the contract's parts work for, in bytes. It holds the largest envelope of a
   snapshot part or an event (ids of 100 characters that JSON writes with six bytes each, the
   longest state, numbers of 16 digits) and a portion with one character. */
const smallestMessageLimit = 4096;

class MessageLimit {
  public static readonly smallest = new MessageLimit(smallestMessageLimit);

  // Private, so that no other object of the same shape passes for a checked limit.
  readonly #bytes: number;

  private constructor(bytes: number) {
    this.#bytes = bytes;
  }

  // A number of bytes as a limit, or why it is none. NaN is never at or above the smallest.
  public static read(bytes: number): Result<MessageLimit, "limitTooSmall"> {
    if (bytes >= smallestMessageLimit) {
      return { ok: true, value: new MessageLimit(bytes) };
    }

    return {
      failure: {
        code: "limitTooSmall",
        message: `A limit of ${bytes} bytes is below the smallest one, ${smallestMessageLimit}.`,
      },
      ok: false,
    };
  }

  // The largest size of a message, in bytes of UTF-8.
  public get bytes(): number {
    return this.#bytes;
  }
}

export { MessageLimit, smallestMessageLimit };
