import type { Done, HarnessProcess } from "./harness.ts";
import type { Failure } from "@dm-bench/contract";
import { describe } from "#host/described.ts";

/* Every call the Host makes to a Harness goes through here. A Harness may throw although its types
   say it returns a result; the guard turns that into the same typed failure as a failed result,
   so that a broken Harness is a failure of its Session and never a failure of the Host. An
   interrupt that rejects is a failure of the background work that waits for it. */

interface Unavailable {
  readonly failure: Failure<"harnessUnavailable">;
  readonly ok: false;
}

const unavailable = (message: string): Unavailable => ({
  failure: { code: "harnessUnavailable", message },
  ok: false,
});

const guarded = <Outcome extends { readonly ok: boolean }>(
  call: () => Outcome,
): Outcome | Unavailable => {
  try {
    return call();
  } catch (error) {
    return unavailable(describe(error));
  }
};

/* The interrupt of a process, which settles later. A throw becomes a rejection here, so that the
   background work that waits for it owns every way it can fail. */
const interruptOf = async (process: HarnessProcess): Promise<Done> => {
  const done = await process.interrupt();

  return done;
};

export { guarded, interruptOf };
