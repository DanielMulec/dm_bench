import { largestJsonText, largestJsonValues } from "@dm-bench/contract";
import type { Happening } from "@dm-bench/host";
import type { JsonValue } from "@dm-bench/contract";
import { z } from "zod";

/* Reports that do not fit what the seam promises, as a Harness module that breaks its types could
   hand them on: each with the words the Host must show for it. The Host takes none of them; it
   puts a failure item with these words, denies a permission request whose id it can read, and
   ends the turn when the report was the end of one. Each report is made anew, so that a test may
   keep or change it. */

interface BadReport {
  // Whether the Host denies it to the Harness: a permission request whose id it can read.
  readonly denies: boolean;
  // Whether the report was the end of a turn, which the Host still ends.
  readonly endsTurn: boolean;
  readonly name: string;
  readonly report: () => Happening;
  // The words of the failure item the Host puts for it.
  readonly words: string;
}

/* What a Harness module that breaks the seam's types reports: anything at all, which its types still
   call a Happening. The schema checks nothing; it only passes a value off as one. */
const passedOff = z.custom<Happening>();

const epoch = 0;

// The id under which a bad permission request asks, which the Host must deny.
const badAskId = "ask-bad";

// Deeper than JSON.stringify can write on the pinned Node, which wrote 6,183 levels at most.
const deepLevels = 8000;

// An object that holds itself.
interface Holder {
  readonly kind: "holder";
  self?: Holder;
}

const holdingItself = (): Holder => {
  const holder: Holder = { kind: "holder" };

  holder.self = holder;

  return holder;
};

// Objects nested 8,000 levels deep, read from JSON text, as Claude Code's tool input is read.
const deeplyNested = (): object =>
  z.looseObject({}).parse(JSON.parse(`${'{"d":'.repeat(deepLevels)}1${"}".repeat(deepLevels)}`));

// A field that a Harness module reads from where there is none: its value is undefined.
interface Nowhere {
  readonly field?: string;
}

const nowhere: Nowhere = {};

// A permission request as the seam promises it, which each bad one changes in one field.
const fitting = { askId: badAskId, input: {}, toolName: "Bash", type: "asked" } as const;

const denied = (why: string): string =>
  `The Harness reported a permission request that the Host could not read (${why}). The Host denied it.`;

const endOfTurn = (why: string): string =>
  `The Harness reported the end of a turn that the Host could not read (failure: ${why}).`;

const piece = (why: string): string =>
  `The Harness reported a piece of text that the Host could not read (text: ${why}).`;

const noKind = "The Harness reported something that the Host could not read (no kind it knows).";

const notJson = "input: is not JSON";

const tooLargeToShow = `too large to show: written out, it holds more than ${largestJsonValues} values or ${largestJsonText} characters`;

const none = 0;

const one = 1;

const receivedObject = "Invalid input: expected string, received object";

const receivedUndefined = "Invalid input: expected string, received undefined";

// A text that cannot be made a text: turning it into one throws.
const noText = {
  toString: (): string => {
    throw new Error("no text");
  },
};

// A value that throws when it is read, as a getter of a Harness module may.
const unreadable = (words: string): never => {
  throw new Error(words);
};

// A piece whose text throws when it is read.
const unreadableText = (): Happening =>
  passedOff.parse({
    get text(): string {
      return unreadable("no text to read");
    },
    type: "textPiece",
  });

// A permission request whose input holds itself, which a test can send in any phase.
const askedWithItself: BadReport = {
  denies: true,
  endsTurn: false,
  name: "a permission request whose input holds itself",
  report: () => passedOff.parse({ ...fitting, input: holdingItself() }),
  words: denied("input: holds itself"),
};

// Arrays each holding the next one twice: in memory 25 arrays and a text, written out 2^25 texts.
const sharedLevels = 25;

const sharedManyTimes = (): JsonValue => {
  let shared: JsonValue = "shared text";

  for (let level = none; level < sharedLevels; level += one) {
    shared = [shared, shared];
  }

  return shared;
};

/* An input that holds itself at the first look and a text at every later one, as a getter of a
   Harness module may: the Host must hold nothing of it, and refuse it as it saw it. */
const holdingItselfOnce = (): JsonValue => {
  let looked = false;
  const input = {};

  Object.defineProperty(input, "next", {
    enumerable: true,
    get: (): JsonValue => {
      const first = !looked;

      looked = true;

      return first ? input : "text";
    },
  });

  return input;
};

const askedBadly: readonly BadReport[] = [
  askedWithItself,
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose input holds itself at the first look only",
    report: () => passedOff.parse({ ...fitting, input: holdingItselfOnce() }),
    words: denied("input: holds itself"),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose input holds a text longer than the Host shows",
    report: () => passedOff.parse({ ...fitting, input: "x".repeat(largestJsonText + one) }),
    words: denied(`input: ${tooLargeToShow}`),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose input shares one array many times, too large to write",
    report: () => passedOff.parse({ ...fitting, input: sharedManyTimes() }),
    words: denied(`input: ${tooLargeToShow}`),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose input JSON.parse read nested 8,000 levels deep",
    report: () => passedOff.parse({ ...fitting, input: deeplyNested() }),
    words: denied("input: nested deeper than 1000 levels, too deep to show"),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose input holds a BigInt",
    report: () => passedOff.parse({ ...fitting, input: { count: 10n } }),
    words: denied(notJson),
  },
  ...(
    [
      ["a Date", new Date(epoch)],
      ["a Map", new Map([["key", "value"]])],
      ["a Set", new Set(["value"])],
    ] as const
  ).map(([what, held]: readonly [string, Readonly<object>]) => ({
    denies: true,
    endsTurn: false,
    name: `a permission request whose input holds ${what}`,
    report: (): Happening => passedOff.parse({ ...fitting, input: { held } }),
    words: denied(notJson),
  })),
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose input is undefined",
    report: () => passedOff.parse({ ...fitting, input: nowhere.field }),
    words: denied(notJson),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request without a toolName",
    report: () => passedOff.parse({ askId: badAskId, input: {}, type: "asked" }),
    words: denied(`toolName: ${receivedUndefined}`),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request with an empty toolName",
    report: () => passedOff.parse({ ...fitting, toolName: "" }),
    words: denied("toolName: Too small: expected string to have >=1 characters"),
  },
  {
    denies: true,
    endsTurn: false,
    name: "a permission request whose toolName throws when it is read",
    report: () =>
      passedOff.parse({
        ...fitting,
        get toolName(): string {
          return unreadable("no tool name to read");
        },
      }),
    words: denied("reading it failed: no tool name to read"),
  },
  {
    denies: false,
    endsTurn: false,
    name: "a permission request without an id",
    report: () => passedOff.parse({ input: {}, toolName: "Bash", type: "asked" }),
    words: `The Harness reported a permission request that the Host could not read (askId: ${receivedUndefined}). It had no id, so the Host could not deny it.`,
  },
];

// An end of a turn whose failure is an object, which a test can send in any phase.
const endedWithAnObject: BadReport = {
  denies: false,
  endsTurn: true,
  name: "an end of a turn whose failure is an object",
  report: () => passedOff.parse({ failure: { code: 7 }, type: "turnEnded" }),
  words: endOfTurn(receivedObject),
};

const endedBadly: readonly BadReport[] = [
  endedWithAnObject,
  {
    denies: false,
    endsTurn: true,
    name: "an end of a turn whose failure holds itself",
    report: () => passedOff.parse({ failure: holdingItself(), type: "turnEnded" }),
    words: endOfTurn(receivedObject),
  },
  {
    denies: false,
    endsTurn: true,
    name: "an end of a turn whose failure throws when it is read",
    report: () =>
      passedOff.parse({
        get failure(): string {
          return unreadable("no failure to read");
        },
        type: "turnEnded",
      }),
    words:
      "The Harness reported the end of a turn that the Host could not read (reading it failed: no failure to read).",
  },
  {
    denies: false,
    endsTurn: true,
    name: "an end of a turn whose failure is undefined",
    report: () => passedOff.parse({ failure: nowhere.field, type: "turnEnded" }),
    words: endOfTurn(receivedUndefined),
  },
];

// A piece of text whose text is a number, which a test can flood the Host with.
const numberPiece: BadReport = {
  denies: false,
  endsTurn: false,
  name: "a piece of text whose text is a number",
  report: () => passedOff.parse({ text: 42, type: "textPiece" }),
  words: piece("Invalid input: expected string, received number"),
};

const otherwiseBad: readonly BadReport[] = [
  numberPiece,
  {
    denies: false,
    endsTurn: false,
    name: "a piece of text without text",
    report: () => passedOff.parse({ type: "textPiece" }),
    words: piece(receivedUndefined),
  },
  {
    denies: false,
    endsTurn: false,
    name: "a piece of text whose text is null",
    report: () => passedOff.parse(JSON.parse('{"text":null,"type":"textPiece"}')),
    words: piece("Invalid input: expected string, received null"),
  },
  {
    denies: false,
    endsTurn: false,
    name: "a piece of text whose text is an array",
    report: () => passedOff.parse({ text: ["x"], type: "textPiece" }),
    words: piece("Invalid input: expected string, received array"),
  },
  {
    denies: false,
    endsTurn: false,
    name: "a piece of text whose text is an object that cannot be made a text",
    report: () => passedOff.parse({ text: noText, type: "textPiece" }),
    words: piece(receivedObject),
  },
  {
    denies: false,
    endsTurn: false,
    name: "a piece of text whose text throws when it is read",
    report: unreadableText,
    words:
      "The Harness reported a piece of text that the Host could not read (reading it failed: no text to read).",
  },
  {
    denies: false,
    endsTurn: false,
    name: "a withdrawal without an id",
    report: () => passedOff.parse({ type: "withdrawn" }),
    words: `The Harness reported a withdrawal that the Host could not read (askId: ${receivedUndefined}).`,
  },
  {
    denies: false,
    endsTurn: false,
    name: "a report of an unknown kind",
    report: () => passedOff.parse({ type: "somethingNew" }),
    words: noKind,
  },
  {
    denies: false,
    endsTurn: false,
    name: "a report that is null",
    report: () => passedOff.parse(JSON.parse("null")),
    words: noKind,
  },
  {
    denies: false,
    endsTurn: false,
    name: "a report that is a text",
    report: () => passedOff.parse("hello"),
    words: noKind,
  },
];

const badReports: readonly BadReport[] = [...askedBadly, ...endedBadly, ...otherwiseBad];

// What the words for every one of them say, so that a run can count them.
const couldNotRead = "that the Host could not read";

export { askedWithItself, badAskId, badReports, couldNotRead, endedWithAnObject, numberPiece };

export type { BadReport };
