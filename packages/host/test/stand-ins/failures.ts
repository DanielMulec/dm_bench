import type { Done } from "@dm-bench/host";
import type { Failure } from "@dm-bench/contract";
import { smallestMessageLimit } from "@dm-bench/contract";
import { z } from "zod";

/* The failures the stand-in injects into the calls the Host makes to it: each is a throw of some
   kind, a failed result, something given back that is no result, or for an interrupt a rejection
   or a promise that does not settle. */

/* The calls the Host makes to the stand-in, and the two looks at a process's output: its
   `happenings` and the iterator they give ([Symbol.asyncIterator]()). */
type Call = "answer" | "close" | "happenings" | "interrupt" | "iterate" | "open" | "send";

/* How a call fails: by a throw of an Error, of a text, of an object with the failure's words, of
   a value that holds itself, of one with words far longer than a failure's, of a function, which
   has no JSON text, of an Error whose message is not text (also one whose name throws), or of a value whose description itself throws (an Error whose message
   throws when it is read, a revoked Proxy); by a failed result; and for an interrupt also by a
   rejection, by a promise that never settles, or by one that rejects only when the test lets it
   (`rejectInterrupts`). A Harness module that breaks its types can also give back, in place of a
   result, nothing, null, a number, an object of another shape, a promise, a promise that rejects
   once the call is over, or an object whose parts throw when they are read (`give…`); and an open can give an object without a process's
   calls in place of its process (`giveEmptyProcess`). It can also give a result that holds such a
   promise where the Host checks it: as the words of a failed result (`giveRejectingWords`), as
   the value of one that worked (`giveRejectingValue`, which is the process of an open), as the
   `send` of the process an open gives (`giveRejectingSend`), as the `next` of an output's
   iterator (`giveRejectingNext`), or as a value beside the words of a failed result, which the
   check of an open reads while it tries the shape of a result that worked
   (`giveRejectingBeside`). */
type HowItFails =
  | "giveEmptyProcess"
  | "giveNothing"
  | "giveNull"
  | "giveNumber"
  | "giveAnotherObject"
  | "givePromise"
  | "giveRejecting"
  | "giveRejectingBeside"
  | "giveRejectingNext"
  | "giveRejectingSend"
  | "giveRejectingValue"
  | "giveRejectingWords"
  | "giveThrowingParts"
  | "hang"
  | "later"
  | "reject"
  | "result"
  | "throw"
  | "throwCircular"
  | "throwLong"
  | "throwMessageNotText"
  | "throwNamelessNotText"
  | "throwNothing"
  | "throwOther"
  | "throwRevoked"
  | "throwText"
  | "throwUndescribable";

// A failure the stand-in injects into one call.
interface Injected {
  readonly how: HowItFails;
  readonly message: string;
}

interface Unavailable {
  readonly failure: Failure<"harnessUnavailable">;
  readonly ok: false;
}

// Far longer than the words of a failure may be.
const longWords = "x".repeat(smallestMessageLimit);

// A value that holds itself, which has no JSON text.
interface Circular {
  readonly message: string;
  self?: Circular;
}

// A Harness may throw what is not an Error; the types of the stand-in cannot say so.
const throwValue = (cause: unknown): never => {
  throw cause;
};

const circular = (message: string): Circular => {
  const thrown: Circular = { message };

  thrown.self = thrown;

  return thrown;
};

// An Error whose message throws when it is read.
const undescribable = (message: string): Error => {
  const thrown = new Error(message);

  Object.defineProperty(thrown, "message", {
    get: (): never => throwValue(new Error(`the message of ${message} cannot be read`)),
  });

  return thrown;
};

// A Proxy that was revoked: every look at it throws, also whether it is an Error.
const revoked = (message: string): Error => {
  const { proxy, revoke } = Proxy.revocable(new Error(message), {});

  revoke();

  return proxy;
};

// What a call gives back in place of a result; the types of the stand-in cannot say so.
const noResult = z.custom<Unavailable>();

// A number in place of a result.
const aNumber = 42;

// Where nothing is, which gives undefined when it is read.
interface Nowhere {
  readonly result?: Unavailable;
}

const nowhere: Nowhere = {};

// An object whose `ok` throws when it is read.
const throwingParts = (message: string): Unavailable =>
  noResult.parse(
    Object.defineProperty({}, "ok", {
      enumerable: true,
      get: (): never => throwValue(new Error(message)),
    }),
  );

const failedResult = (message: string): Unavailable => ({
  failure: { code: "harnessUnavailable", message },
  ok: false,
});

/* A promise that rejects with the failure's words after the call that gave it is over, when the
   Host has already refused it as no result: nothing of the call waits for it any more. */
const rejectingLater = (message: string): Unavailable => {
  const { promise, reject } = Promise.withResolvers<never>();

  setImmediate(() => {
    reject(new Error(message));
  });

  return noResult.parse(promise);
};

// A failed result whose words are such a promise, which the Host's check reads as words.
const rejectingWords = (message: string): Unavailable =>
  noResult.parse({
    failure: { code: "harnessUnavailable", message: rejectingLater(message) },
    ok: false,
  });

// A result that worked, whose value is such a promise, which the check of an open reads.
const rejectingValue = (message: string): Unavailable =>
  noResult.parse({ ok: true, value: rejectingLater(message) });

const calledNever = (): void => {
  // The Host refuses the process before it calls any of its calls.
};

// An open's result whose process has such a promise as its send, which the check reads.
const rejectingSend = (message: string): Unavailable =>
  noResult.parse({
    ok: true,
    value: {
      answer: calledNever,
      close: calledNever,
      interrupt: calledNever,
      send: rejectingLater(message),
    },
  });

// A failed result with words, and beside them a value that is such a promise.
const rejectingBeside = (message: string): Unavailable =>
  noResult.parse({ ...failedResult(message), value: rejectingLater(message) });

// An iterator whose next is such a promise, which the check of an iterator reads.
const rejectingNext = (message: string): Unavailable =>
  noResult.parse({ next: rejectingLater(message) });

// A TypeError whose message is an object with the failure's words, not a text.
const messageNotText = (message: string): Error =>
  Object.defineProperty(new TypeError(message), "message", { value: { words: message } });

// The same, whose name throws when it is read.
const namelessNotText = (message: string): Error =>
  Object.defineProperty(messageNotText(message), "name", {
    get: (): never => throwValue(new Error(`the name of ${message} cannot be read`)),
  });

/* What a call does that fails in each way: it throws, gives something that is no result, or
   gives the failed result. */
const failing = {
  giveAnotherObject: (message): Unavailable => noResult.parse({ error: message, ok: false }),
  giveEmptyProcess: (): Unavailable => noResult.parse({ ok: true, value: {} }),
  giveNothing: (): Unavailable => noResult.parse(nowhere.result),
  giveNull: (): Unavailable => noResult.parse(JSON.parse("null")),
  giveNumber: (): Unavailable => noResult.parse(aNumber),
  givePromise: (): Unavailable => noResult.parse(Promise.resolve()),
  giveRejecting: rejectingLater,
  giveRejectingBeside: rejectingBeside,
  giveRejectingNext: rejectingNext,
  giveRejectingSend: rejectingSend,
  giveRejectingValue: rejectingValue,
  giveRejectingWords: rejectingWords,
  giveThrowingParts: throwingParts,
  hang: failedResult,
  later: failedResult,
  reject: failedResult,
  result: failedResult,
  throw: (message): never => throwValue(new Error(message)),
  throwCircular: (message): never => throwValue(circular(message)),
  throwLong: (message): never => throwValue({ message: `${message}${longWords}` }),
  throwMessageNotText: (message): never => throwValue(messageNotText(message)),
  throwNamelessNotText: (message): never => throwValue(namelessNotText(message)),
  throwNothing: (message): never => throwValue((): string => message),
  throwOther: (message): never => throwValue({ message }),
  throwRevoked: (message): never => throwValue(revoked(message)),
  throwText: (message): never => throwValue(message),
  throwUndescribable: (message): never => throwValue(undescribable(message)),
} satisfies Record<HowItFails, (message: string) => Unavailable>;

// A call that fails by a throw throws; a way of giving no result gives that; any other the failed result.
const failedWith = ({ how, message }: Injected): Unavailable => failing[how](message);

/* The ways in which a call gives back something that is no result, the one list of them for the
   stand-in, the Host's tests and the stress test. */
const givesNoResult: readonly HowItFails[] = [
  "giveAnotherObject",
  "giveNothing",
  "giveNull",
  "giveNumber",
  "givePromise",
  "giveRejecting",
  "giveThrowingParts",
];

const noResultWays: ReadonlySet<HowItFails> = new Set(givesNoResult);

/* What a look at the output gives that fails as planned (a getter and an iterator have no result
   to fail with): what is no output or no iterator where the plan is to give no result, an object
   without a `next` for an iterator planned as a failed result, and otherwise a throw, of an Error
   with the failure's words where the way is no throw. */
const lookFailing = (injected: Injected, look: "happenings" | "iterate"): Unavailable => {
  if (noResultWays.has(injected.how) || injected.how === "giveRejectingNext") {
    return failedWith(injected);
  }

  if (look === "iterate" && injected.how === "result") {
    return noResult.parse({});
  }

  failedWith(injected);

  return throwValue(new Error(injected.message));
};

// An interrupt that fails as planned: it never settles, rejects, throws, or gives a failed result.
const interruptFailing = async (injected: Injected): Promise<Done> => {
  if (injected.how === "hang") {
    const never = await Promise.withResolvers<Done>().promise;

    return never;
  }

  if (injected.how === "reject") {
    throw new Error(injected.message);
  }

  return failedWith(injected);
};

/* Gives an object of the stand-in a part besides the ones the Host calls, which throws when it is
   read, as an object of a library may have one: the Host reads only what it calls, so the part
   changes nothing. */
const withAnUnreadPart = <Given extends object>(given: Given): Given =>
  Object.defineProperty(given, "unread", {
    enumerable: true,
    get: (): never => throwValue(new Error("This part of the stand-in is not to be read.")),
  });

/* Gives an object of the stand-in as a function that carries its parts: what the seam asks for,
   such as an AsyncIterable, may be a function as well as a plain object, and the Host must take
   either. */
const asAFunction = <Given extends object>(given: Given): Given =>
  Object.assign((): void => {
    // The function is never called; it only carries the parts.
  }, given);

// The forms of the stand-in's objects that the seam allows and the Host must take.
const forms = { asAFunction, withAnUnreadPart };

export { failedWith, forms, givesNoResult, interruptFailing, lookFailing };

export type { Call, HowItFails, Injected };
