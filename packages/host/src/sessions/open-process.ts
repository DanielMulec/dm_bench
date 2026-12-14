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
import type { Failure, Result } from "@dm-bench/contract";
import { guarded, interruptOf } from "#host/harness/guard.ts";
import type { Misfit } from "#host/harness/reports.ts";
import { reportSchema } from "#host/harness/reports.ts";
import { z } from "zod";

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

/* Why an interrupt failed, by a failed result or by a rejection, or that it worked. Whether it
   worked is kept apart from the words, so that no words of a Harness can pass for a success. */
type InterruptOutcome =
  | { readonly reason: string; readonly worked: false }
  | { readonly worked: true };

const interruptOutcomeOf = (outcome: Settled<Done>): InterruptOutcome => {
  if (!outcome.ok) {
    return { reason: wordsOf(outcome.reason), worked: false };
  }

  return outcome.value.ok
    ? { worked: true }
    : { reason: wordsOf(outcome.value.failure.message), worked: false };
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
        const interrupted = interruptOutcomeOf(outcome);

        if (!interrupted.worked) {
          this.#context.interruptFailed({ reason: interrupted.reason, stop });
        }
      },
      work: interruptOf(this.#process),
    });
  }

  public send(prompt: Prompt): Done {
    return guarded(() => this.#process.send(prompt));
  }
}

/* A process that opened but whose output cannot be read: its `happenings`, or the iterator they
   give, threw. The output is the one way the Host learns that a process ended (ADR 0012), so it
   can never learn that this one did: the Session holds it, as a process to close. */
interface Unread {
  readonly failure: Failure<"harnessUnavailable">;
  readonly ok: false;
  readonly unread: Readonly<OpenProcess>;
}

// A process opened and read, one that could not be opened, or one whose output cannot be read.
type Opened = Result<Readonly<OpenProcess>, "harnessUnavailable"> | Unread;

/* What reading an output needs of the iterator a Harness gives for it: a `next` to call. A Harness
   module that breaks its types could give something else, and reading it would fail at once, which
   the Host would take for the end of the process. */
const iteratorSchema = z.looseObject({
  next: z.instanceof(Function),
});

const noIterator: Failure<"harnessUnavailable"> = {
  code: "harnessUnavailable",
  message: "its iterator has no next() to call.",
};

/* The iterator of a process's output; a Harness may fail to give one, by a throw or by giving
   something that is no iterator. */
const outputOf = (
  process: HarnessProcess,
): Result<Readonly<AsyncIterator<Happening>>, "harnessUnavailable"> => {
  const iterator = process.happenings[Symbol.asyncIterator]();

  return iteratorSchema.safeParse(iterator).success
    ? { ok: true, value: iterator }
    : { failure: noIterator, ok: false };
};

/* Reads what the process reports until its output ends. It is heard as anything, and taken only
   when it is what the seam promises. */
const readOutput = (
  items: Readonly<AsyncIterator<Happening>>,
  sessionId: string,
  context: ProcessContext,
): void => {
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
    items: () => ({ [Symbol.asyncIterator]: (): Readonly<AsyncIterator<Happening>> => items }),
    name: `the output of Session ${sessionId}`,
    promised: reportSchema,
  });
};

/* Opens a Harness process for a Session, inside the failure handling, and starts reading what it
   reports until its output ends. Each look at the output is made inside the failure handling as
   well. */
const openProcess = (harness: Harness, place: SessionPlace, context: ProcessContext): Opened => {
  const opened = guarded(() => harness.open(place));

  if (!opened.ok) {
    return opened;
  }

  const held = new OpenProcess(opened.value, context);
  const output = guarded(() => outputOf(opened.value));

  if (!output.ok) {
    return { failure: output.failure, ok: false, unread: held };
  }

  readOutput(output.value, place.sessionId, context);

  return { ok: true, value: held };
};

export { openProcess };

export type { OpenProcess, Opened, Unread };
