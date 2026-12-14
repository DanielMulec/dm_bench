import { jsonValueSchema, largestFailureMessageLength, toolNameSchema } from "@dm-bench/contract";
import type { JsonValue } from "@dm-bench/contract";
import { describe } from "#host/described.ts";
import { z } from "zod";

/* What a Harness reports, as the seam promises it, and the reading of every report where it
   enters the Host. A Harness module may break its types, as any code can; the Host takes a report
   only when it is what the seam promises, so that nothing a Harness reports can become an item
   that a Client cannot read or that the Host cannot write. The schema is made of the contract's
   own parts: a tool's name is checked as an item needs it, and an input, once it is copied, as
   the contract checks it (ownInput). */

// An input is taken as it is here, and copied and checked once the rest of its report fits.
const uncheckedInput = z.custom<JsonValue>();

const happeningSchema = z.discriminatedUnion("type", [
  z.object({ text: z.string(), type: z.literal("textPiece") }).readonly(),
  z
    .object({
      askId: z.string(),
      input: uncheckedInput,
      toolName: toolNameSchema,
      type: z.literal("asked"),
    })
    .readonly(),
  z.object({ askId: z.string(), type: z.literal("withdrawn") }).readonly(),
  z.object({ failure: z.string().exactOptional(), type: z.literal("turnEnded") }).readonly(),
]);

// What a Harness reports while its process runs, in the order it happens.
type Happening = z.infer<typeof happeningSchema>;

/* A report that is not what the seam promises: the words of the failure item it becomes, the id of
   a permission request when the Host can read one and so deny it, and whether it was the end of
   a turn, which the Host still ends. */
interface Misfit {
  readonly askId?: string;
  readonly endsTurn: boolean;
  readonly words: string;
}

type Read =
  | { readonly misfit: Misfit; readonly ok: false }
  | { readonly ok: true; readonly value: Happening };

// Each kind of report, as a failure item names it.
const kinds = {
  asked: "a permission request",
  textPiece: "a piece of text",
  turnEnded: "the end of a turn",
  withdrawn: "a withdrawal",
} as const;

type Kind = keyof typeof kinds;

const kindSchema = z
  .object({ type: z.enum(["asked", "textPiece", "turnEnded", "withdrawn"]) })
  .readonly();

const askIdSchema = z.object({ askId: z.string() }).readonly();

// The id of a permission request, when the Host can read it.
interface AskId {
  readonly askId?: string;
}

const noId: AskId = {};

// One issue of a report, as far as its words go.
interface Issue {
  readonly message: string;
  readonly path: readonly PropertyKey[];
}

const start = 0;

/* The words of a failure item for a report the Host could not read, and why, cut so that the
   whole stays within the length of a failure's words. */
const couldNotRead = (what: string, why: string, after = ""): string => {
  const before = `The Harness reported ${what} that the Host could not read (`;
  const close = `).${after}`;
  const room = largestFailureMessageLength - before.length - close.length;

  return `${before}${why.slice(start, room)}${close}`;
};

// Each issue as "where: what", the way a person reads it.
const whyOf = (issues: readonly Issue[]): string =>
  issues
    .map(({ message, path }) =>
      path.length === start ? message : `${path.map(String).join(".")}: ${message}`,
    )
    .join("; ");

// A permission request with an id the Host can read is denied, so that the Harness does not wait.
const askedMisfit = (asked: AskId, why: string): Misfit =>
  "askId" in asked
    ? {
        askId: asked.askId,
        endsTurn: false,
        words: couldNotRead(kinds.asked, why, " The Host denied it."),
      }
    : {
        endsTurn: false,
        words: couldNotRead(kinds.asked, why, " It had no id, so the Host could not deny it."),
      };

const misfitOf = (kind: Kind | "none", asked: AskId, why: string): Misfit => {
  if (kind === "none") {
    return { endsTurn: false, words: couldNotRead("something", why) };
  }

  return kind === "asked"
    ? askedMisfit(asked, why)
    : { endsTurn: kind === "turnEnded", words: couldNotRead(kinds[kind], why) };
};

// A report as the seam promises it, or why it is not, and whether reading it threw.
type Checked<Value = Happening> =
  | { readonly ok: false; readonly threw: boolean; readonly why: string }
  | { readonly ok: true; readonly value: Value };

// Words for a report whose reading failed, by what was thrown.
const readingFailed = (cause: unknown): string => `reading it failed: ${describe(cause)}`;

// A copy of the input, made as the HTML structured clone does; it reads every part once.
const copied = (input: JsonValue): Checked<JsonValue> => {
  try {
    return { ok: true, value: structuredClone(input) };
  } catch (error) {
    return { ok: false, threw: true, why: readingFailed(error) };
  }
};

// The issues of an input, where they are in its report.
const inInput = (issues: readonly Issue[]): readonly Issue[] =>
  issues.map(({ message, path }) => ({ message, path: ["input", ...path] }));

/* The input of a permission request, copied first and then checked once, as the contract checks
   it: the Host holds a copy of its own, so that a Harness that changes the input after it
   reported it cannot change what the Host shows, and what the Host holds is plain JSON, without a
   toJSON, a getter or a prototype that could make it write or read otherwise than it was checked.
   An object whose prototype is not an object's is copied as a plain object of its own enumerable
   data. Where the copy fails, the input itself is checked, so that its refusal has the same words
   as when the check comes first: a value that is not JSON, or a part that throws when it is read;
   an input that passes that check and still cannot be copied (a Proxy) fails as its copy failed.
   The cost grows with the input's size: one copy and one check for each report. */
const ownInput = (input: JsonValue): Checked<JsonValue> => {
  const copy = copied(input);
  const read = jsonValueSchema.safeParse(copy.ok ? copy.value : input);

  if (!read.success) {
    return { ok: false, threw: false, why: whyOf(inInput(read.error.issues)) };
  }

  return copy.ok ? { ok: true, value: read.data } : { ok: false, threw: true, why: copy.why };
};

/* Checks a report. A report may throw while it is read (a getter, a Proxy), so the check runs
   inside the failure handling, and such a report is one the Host cannot read. */
const checked = (check: () => ReturnType<typeof happeningSchema.safeParse>): Checked => {
  try {
    const read = check();

    if (!read.success) {
      return { ok: false, threw: false, why: whyOf(read.error.issues) };
    }

    if (read.data.type !== "asked") {
      return { ok: true, value: read.data };
    }

    const input = ownInput(read.data.input);

    return input.ok ? { ok: true, value: { ...read.data, input: input.value } } : input;
  } catch (error) {
    return { ok: false, threw: true, why: readingFailed(error) };
  }
};

/* Reads one part of a report on its own, as far as it can be read: a report whose other parts
   throw may still say its kind and the id of its permission request. */
const partOf = <Part>(read: () => Part | undefined, unread: Part): Part => {
  try {
    return read() ?? unread;
  } catch {
    return unread;
  }
};

/* The reading of one report of a Harness: the report as the seam promises it, or a misfit that
   says why it is not. It never fails. */
const reportSchema = z.unknown().transform((report): Read => {
  const read = checked(() => happeningSchema.safeParse(report));

  if (read.ok) {
    return read;
  }

  const kind = partOf(() => kindSchema.safeParse(report).data?.type, "none");
  const asked = partOf(() => askIdSchema.safeParse(report).data, noId);
  const why = kind === "none" && !read.threw ? "no kind it knows" : read.why;

  return { misfit: misfitOf(kind, asked, why), ok: false };
});

export { reportSchema };

export type { Happening, Misfit };
