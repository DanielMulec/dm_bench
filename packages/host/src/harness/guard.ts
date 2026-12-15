import type { Background, Promised } from "#host/background/background.ts";
import type { Done, Happening, HarnessProcess } from "./harness.ts";
import type { Failure, Result } from "@dm-bench/contract";
import { describe } from "#host/described.ts";
import { isPromise } from "node:util/types";
import { z } from "zod";

/* Every call the Host makes to a Harness goes through here, but for the `next` of an output's
   iterator: the background work calls that one and, when it gives up reading, the iterator's
   `return` (background/background.ts, read), inside its own failure handling, and each item it gives is checked as a report (reports.ts). A Harness may throw although its types
   say it returns a result, or give back something that is no result: nothing, a number, an object
   of another shape, a promise. The guard turns either into the same typed failure as a failed
   result, so that a broken Harness is a failure of its Session and never a failure of the Host.
   Of a result it hands on the Host's own copy, which the check makes, so that nothing the Host
   holds of it changes or throws when it is read later (the check may read a part once for each
   shape it tries; each try copies only what it read); a process and an iterator are kept as they are, for
   each call to them comes through here as well. An interrupt that rejects is a failure of
   the background work that waits for it. A promise that a call gives back, whether refused or
   taken as a result, is waited for in the background as well, with its outcome left aside:
   nothing else waits for it, and its rejection would otherwise end the Host's process. So is a
   promise that the check finds in a part of a result it reads, such as the words of a failure or
   the process of an open: the check refuses it, so the call fails, and the promise goes to the
   background. A promise in a part the check does not read is not seen here. */

interface Unavailable {
  readonly failure: Failure<"harnessUnavailable">;
  readonly ok: false;
}

// The words for a call that gave back no result: the Harness gave no words either.
const noResult = "Something that is not a result was given back.";

const unavailable = (message: string): Unavailable => ({
  failure: { code: "harnessUnavailable", message },
  ok: false,
});

const failedSchema = z.object({
  failure: z.object({ code: z.literal("harnessUnavailable"), message: z.string() }),
  ok: z.literal(false),
});

// The result of a call that gives nothing back when it works.
const doneSchema: z.ZodType<Done> = z.union([z.object({ ok: z.literal(true) }), failedSchema]);

const aFunction = z.instanceof(Function);

// The check names, in each part it refused, what it read there.
const reportInput = { reportInput: true } as const;

/* What the check says of a part it refused, as far as the guard looks for a promise in it: what
   it read there, and for a union what each shape it tried refused, since a promise may stand in
   any of them. */
interface Refused {
  readonly errors?: readonly (readonly Refused[])[];
  readonly input?: unknown;
}

const none = 0;

/* The promises the check read in the parts it refused, also in each shape a union tried. Growth:
   the issues follow the shape of the result the check expects, which does not grow. */
const promisesIn = (issues: readonly Refused[]): readonly Readonly<Promise<unknown>>[] =>
  issues.length === none
    ? []
    : [
        ...issues.flatMap(({ input }) => (isPromise(input) ? [input] : [])),
        ...promisesIn(issues.flatMap(({ errors = [] }) => errors.flat())),
      ];

/* The promises read in the call the guard checks now: what it gave back, and what its check read
   in a part it refused. The check of a part kept as it is is Zod's custom check, which can only
   say yes or no, so it notes what it read here as well. A call and its check run in one step and
   never wait, so the guard hands them all to the background at the end of its check, and nothing
   stays here between two calls. */
const readInThisCall = new Set<Readonly<Promise<unknown>>>();

const note = (promises: readonly Readonly<Promise<unknown>>[]): void => {
  for (const promise of promises) {
    readInThisCall.add(promise);
  }
};

/* A part that is kept as it is, and that must pass a check of the parts the Host calls on it. A
   promise in its place, or in place of one of its calls, is noted, also when the check reads it
   while it tries a shape that a union then leaves aside. */
const keptAsItIs = <Kept>(calls: Promised<object>): z.ZodType<Kept> =>
  z.custom<Kept>((given) => {
    const checked = calls.safeParse(given, reportInput);

    note(isPromise(given) ? [given] : []);
    note(promisesIn(checked.error?.issues ?? []));

    return checked.success;
  });

// Reads only the four calls: a part of the process besides them is not read, so it cannot throw.
const callsSchema = z.object({
  answer: aFunction,
  close: aFunction,
  interrupt: aFunction,
  send: aFunction,
});

/* The process an open gives is kept as it is, for each of its calls is made through the guard as
   well; it must have the four calls to be one. */
const processSchema = keptAsItIs<HarnessProcess>(callsSchema);

const openedSchema: z.ZodType<Result<HarnessProcess, "harnessUnavailable">> = z.union([
  z.object({ ok: z.literal(true), value: processSchema }),
  failedSchema,
]);

/* What reading an output needs of the iterator a Harness gives for it: a `next` to call. It is
   kept as it is, for reading calls its `next` on it; checking it reads its `next` once and no
   other part of it, so that a part the Host never calls cannot fail the check. */
const withNext = z.object({ next: z.instanceof(Function) });

const iteratorSchema = keptAsItIs<AsyncIterator<Happening>>(withNext);

/* What a process's `happenings` must be: an object or a function, as an AsyncIterable may be
   either, kept as it is, for the iterator is asked of it through here; one that gives none throws
   when it is asked. */
const anObject = z.object({});

const happeningsSchema = z.custom<AsyncIterable<Happening>>(
  (given) => anObject.safeParse(given).success || aFunction.safeParse(given).success,
);

const leftAside = (): void => {
  // How a promise that a call gave back settles concerns no one: the call was judged at once.
};

// Hands each promise read in this call, once, to the background, which owns its rejection.
const handOver = (background: Readonly<Background>): void => {
  for (const work of readInThisCall) {
    background.run({ name: "a promise a Harness call gave back", settled: leftAside, work });
  }

  readInThisCall.clear();
};

/* Makes a call and checks what it gives back against what it promised, both inside the failure
   handling: a part of the result that throws when it is read is a throw of the call. */
const given = <Outcome>(
  call: () => Outcome,
  promised: Promised<Outcome>,
  background: Readonly<Background>,
): Result<Outcome, "harnessUnavailable"> => {
  try {
    const called = call();

    note(isPromise(called) ? [called] : []);

    const outcome = promised.safeParse(called, reportInput);

    if (outcome.success) {
      return { ok: true, value: outcome.data };
    }

    // A promise in a part the check refused fails the call all the same.
    note(promisesIn(outcome.error.issues));

    return unavailable(noResult);
  } catch (error) {
    return unavailable(describe(error));
  } finally {
    // Every promise read goes to the background, also when the check threw.
    handOver(background);
  }
};

// A call whose result is itself a result: its failure, and a failure of the call, are one.
const guarded = <Outcome extends { readonly ok: boolean }>(
  call: () => Outcome,
  promised: Promised<Outcome>,
  background: Readonly<Background>,
): Outcome | Unavailable => {
  const outcome = given(call, promised, background);

  return outcome.ok ? outcome.value : outcome;
};

/* The interrupt of a process, which settles later. A throw becomes a rejection here, so that the
   background work that waits for it owns every way it can fail; what it settles with is checked
   as any call's result is. */
const interruptOf = async (
  process: HarnessProcess,
  background: Readonly<Background>,
): Promise<Done> => {
  const settled = await process.interrupt();

  return guarded(() => settled, doneSchema, background);
};

export { doneSchema, given, guarded, happeningsSchema, interruptOf, iteratorSchema, openedSchema };
