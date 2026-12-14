import type { Background, Settled } from "#host/background/background.ts";
import type {
  Decision,
  Done,
  Happening,
  Harness,
  HarnessProcess,
  Prompt,
  SessionPlace,
} from "#host/harness/harness.ts";
import { guarded, interruptOf } from "#host/harness/guard.ts";
import type { Misfit } from "#host/harness/reports.ts";
import type { Result } from "@dm-bench/contract";
import { reportSchema } from "#host/harness/reports.ts";

/* The Harness process of a Session, while the Session has one. Every call to it is made inside
   the failure handling; its interrupt settles later, in the background. A Session holds one only
   in the phases that have a process, so an act that needs the process can only be given one
   that exists. */

// What an open process needs of its Session: where what the process does goes.
interface ProcessContext {
  readonly background: Readonly<Background>;
  // The output ended, or failed: the process has ended.
  readonly ended: (ended: { readonly error?: string }) => void;
  readonly happened: (happening: Happening) => void;
  // Puts the failure of the interrupt of this stop at the end of the Host's line.
  readonly interruptFailed: (failed: { readonly reason: string; readonly stop: number }) => void;
  readonly sessionId: string;
  // The process reported something that is not what the seam promises.
  readonly unreadable: (misfit: Misfit) => void;
}

// The words of a failure, also when the Harness gave none.
const wordsOf = (reason: string): string =>
  reason === "" ? "The Harness gave no reason." : reason;

// Why an interrupt failed, by a failed result or by a rejection, or "worked".
const failureOf = (outcome: Settled<Done>): string => {
  if (!outcome.ok) {
    return wordsOf(outcome.reason);
  }

  return outcome.value.ok ? "worked" : wordsOf(outcome.value.failure.message);
};

class OpenProcess {
  readonly #context: ProcessContext;

  readonly #process: HarnessProcess;

  public constructor(process: HarnessProcess, context: ProcessContext) {
    this.#process = process;
    this.#context = context;
  }

  // Hands a decision on a permission request to the Harness.
  public answer(askId: string, decision: Decision): Done {
    return guarded(() => this.#process.answer(askId, decision));
  }

  // Asks the Harness to close the process; its end comes as the end of its output.
  public close(): Done {
    return guarded(() => this.#process.close());
  }

  // Starts the Harness's interrupt in the background, for the stop with this number.
  public interrupt(stop: number): void {
    this.#context.background.run({
      name: `the interrupt of Session ${this.#context.sessionId}`,
      settled: (outcome) => {
        const reason = failureOf(outcome);

        if (reason !== "worked") {
          this.#context.interruptFailed({ reason, stop });
        }
      },
      work: interruptOf(this.#process),
    });
  }

  public send(prompt: Prompt): Done {
    return guarded(() => this.#process.send(prompt));
  }
}

/* Opens a Harness process for a Session, inside the failure handling, and starts reading what it
   reports until its output ends. */
const openProcess = (
  harness: Harness,
  place: SessionPlace,
  context: ProcessContext,
): Result<Readonly<OpenProcess>, "harnessUnavailable"> => {
  const opened = guarded(() => harness.open(place));

  if (!opened.ok) {
    return opened;
  }

  const process = opened.value;

  // What the process reports is heard as anything, and taken only when it is what the seam promises.
  context.background.hear({
    each: (read) => {
      if (read.ok) {
        context.happened(read.value);
      } else {
        context.unreadable(read.misfit);
      }
    },
    ended: (outcome) => {
      context.ended(outcome.ok ? {} : { error: outcome.reason });
    },
    items: () => process.happenings,
    name: `the output of Session ${place.sessionId}`,
    promised: reportSchema,
  });

  return { ok: true, value: new OpenProcess(process, context) };
};

export { openProcess };

export type { OpenProcess };
