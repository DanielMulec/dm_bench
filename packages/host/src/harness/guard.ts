import type { Done, Happening, HarnessProcess } from "./harness.ts";
import type { Failure, Result } from "@dm-bench/contract";
import type { Promised } from "#host/background/background.ts";
import { describe } from "#host/described.ts";
import { z } from "zod";

/* Every call the Host makes to a Harness goes through here. A Harness may throw although its types
   say it returns a result, or give back something that is no result: nothing, a number, an object
   of another shape, a promise. The guard turns either into the same typed failure as a failed
   result, so that a broken Harness is a failure of its Session and never a failure of the Host.
   Of a result it hands on the Host's own copy, checked once, so that nothing the Host holds of it
   changes or throws when it is read later; a process and an iterator are kept as they are, for
   each call to them comes through here as well. An interrupt that rejects is a failure of
   the background work that waits for it. */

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

const callsSchema = z.looseObject({
  answer: aFunction,
  close: aFunction,
  interrupt: aFunction,
  send: aFunction,
});

/* The process an open gives is kept as it is, for each of its calls is made through the guard as
   well; it must have the four calls to be one. */
const processSchema = z.custom<HarnessProcess>((given) => callsSchema.safeParse(given).success);

const openedSchema: z.ZodType<Result<HarnessProcess, "harnessUnavailable">> = z.union([
  z.object({ ok: z.literal(true), value: processSchema }),
  failedSchema,
]);

/* What reading an output needs of the iterator a Harness gives for it: a `next` to call. It is
   kept as it is, for reading calls its `next` on it; checking it reads each of its own
   properties once. */
const withNext = z.looseObject({ next: z.instanceof(Function) });

const iteratorSchema = z.custom<AsyncIterator<Happening>>(
  (given) => withNext.safeParse(given).success,
);

/* Makes a call and checks what it gives back against what it promised, both inside the failure
   handling: a part of the result that throws when it is read is a throw of the call. */
const given = <Outcome>(
  call: () => Outcome,
  promised: Promised<Outcome>,
): Result<Outcome, "harnessUnavailable"> => {
  try {
    const outcome = promised.safeParse(call());

    return outcome.success ? { ok: true, value: outcome.data } : unavailable(noResult);
  } catch (error) {
    return unavailable(describe(error));
  }
};

// A call whose result is itself a result: its failure, and a failure of the call, are one.
const guarded = <Outcome extends { readonly ok: boolean }>(
  call: () => Outcome,
  promised: Promised<Outcome>,
): Outcome | Unavailable => {
  const outcome = given(call, promised);

  return outcome.ok ? outcome.value : outcome;
};

/* The interrupt of a process, which settles later. A throw becomes a rejection here, so that the
   background work that waits for it owns every way it can fail; what it settles with is checked
   as any call's result is. */
const interruptOf = async (process: HarnessProcess): Promise<Done> => {
  const settled = await process.interrupt();

  return guarded(() => settled, doneSchema);
};

export { doneSchema, given, guarded, interruptOf, iteratorSchema, openedSchema };
