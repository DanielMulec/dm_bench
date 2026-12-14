import type { Harness } from "./harness/harness.ts";
import type { Limits } from "./limits.ts";
import type { StopReport } from "./host/parts.ts";
import { describe } from "./described.ts";
import { startHost } from "./start.ts";

/* The Host as a program: it starts a Host, writes one JSON line with the address a Client
   connects to, writes what the Host reports as JSON lines to its error output, and stops when it
   is told to. It ends with exit code 1 when the Host could not listen or a Harness process was
   not confirmed ended, so that whoever started it knows that a process may still be running.
   This is one of the edges where the Host awaits; it holds no state of the Host. */

// What the program is given by the process it runs in.
interface ProgramWorld {
  readonly harness: Harness;
  readonly limits?: Partial<Limits>;
  // Settles when the program is to stop: a signal, or the end of its standard input.
  readonly stopWhen: Readonly<Promise<string>>;
  readonly writeError: (line: string) => void;
  readonly writeOutput: (line: string) => void;
}

const allEnded = 0;

const notAllEnded = 1;

const none = 0;

const failureLine = (message: string): string => JSON.stringify({ failure: message });

// The exit code of a stop, after each process not confirmed ended is named.
const codeOf = (report: StopReport, writeError: (line: string) => void): number => {
  for (const { reason, sessionId } of report.sessions.notConfirmed) {
    writeError(failureLine(`Session ${sessionId} was not confirmed ended: ${reason}`));
  }

  return report.sessions.notConfirmed.length === none ? allEnded : notAllEnded;
};

/* Waits until the program is to stop. A wait that fails, such as an input that breaks, stops the
   program as well, so that the Host is never left running; its error output says why. */
const waitForTheStop = async (
  stopWhen: Readonly<Promise<string>>,
  writeError: (line: string) => void,
): Promise<void> => {
  try {
    await stopWhen;
  } catch (error) {
    writeError(failureLine(`The wait for the stop failed: ${describe(error)}`));
  }
};

const runProgram = async ({
  harness,
  limits = {},
  stopWhen,
  writeError,
  writeOutput,
}: ProgramWorld): Promise<number> => {
  const started = await startHost({
    harness,
    limits,
    reportFailure: (message) => {
      writeError(failureLine(message));
    },
  });

  // The system refused to listen: there is nothing to serve.
  if (!started.ok) {
    writeError(failureLine(started.failure.message));

    return notAllEnded;
  }

  writeOutput(JSON.stringify({ url: started.value.url }));
  await waitForTheStop(stopWhen, writeError);

  const report = await started.value.stop();

  return codeOf(report, writeError);
};

export { runProgram };

export type { ProgramWorld };
