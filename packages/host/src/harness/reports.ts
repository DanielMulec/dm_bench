import { jsonValueSchema, largestFailureMessageLength, toolNameSchema } from "@dm-bench/contract";
import { describe } from "#host/described.ts";
import { z } from "zod";

/* What a Harness reports, as the seam promises it, and the reading of every report where it
   enters the Host. A Harness module may break its types, as any code can; the Host takes a report
   only when it is what the seam promises, so that nothing a Harness reports can become an item
   that a Client cannot read or that the Host cannot write. The schema is made of the contract's
   own parts: an input is checked as the contract checks it, and a tool's name as an item needs
   it. */

const happeningSchema = z.discriminatedUnion("type", [
  z.object({ text: z.string(), type: z.literal("textPiece") }).readonly(),
  z
    .object({
      askId: z.string(),
      input: jsonValueSchema,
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
    return { endsTurn: false, words: couldNotRead("something", "no kind it knows") };
  }

  return kind === "asked"
    ? askedMisfit(asked, why)
    : { endsTurn: kind === "turnEnded", words: couldNotRead(kinds[kind], why) };
};

/* The reading of one report of a Harness: the report as the seam promises it, or a misfit that
   says why it is not. It never fails. A report may throw while it is read (a getter, a Proxy), so
   reading runs inside the failure handling, and such a report is a misfit too. The check walks
   the report once, its input with it. */
const reportSchema = z.unknown().transform((report): Read => {
  try {
    const read = happeningSchema.safeParse(report);

    if (read.success) {
      return { ok: true, value: read.data };
    }

    const kind = kindSchema.safeParse(report).data?.type ?? "none";
    const asked = askIdSchema.safeParse(report).data ?? noId;

    return { misfit: misfitOf(kind, asked, whyOf(read.error.issues)), ok: false };
  } catch (error) {
    const why = `reading it failed: ${describe(error)}`;

    return { misfit: { endsTurn: false, words: couldNotRead("something", why) }, ok: false };
  }
});

export { reportSchema };

export type { Happening, Misfit };
