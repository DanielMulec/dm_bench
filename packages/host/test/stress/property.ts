import {
  VerbosityLevel,
  asyncProperty,
  check,
  defaultReportMessage,
  interruptAfterTimeLimit,
  stringify,
} from "fast-check";
import type { Arbitrary } from "fast-check";
import { describe } from "./ledger.ts";
import { within } from "#test/host/steps.ts";

/* How the stress test runs a property: a fixed number of runs, a fresh seed each time, a limit
   of real time that also ends shrinking, and a report that prints the seed and the failing
   sequence as found (the first of the failures fast-check encountered) as well as shrunk, with
   what went wrong. When the limit passes in the middle of a run, fast-check throws instead of
   reporting; then the report gives fast-check's words, which hold the seed, and the sequence of
   the run in flight, and waits for that run to clean up. A property that held reports nothing,
   an empty text. */

interface Limits {
  // How many runs.
  readonly runs: number;
  // The limit of real time for all runs and the shrinking, in ms.
  readonly time: number;
}

interface InFlight<Plan> {
  readonly plan: Plan;
  readonly run: Readonly<Promise<readonly string[]>>;
}

/* How long the property waits for the run in flight to end after the limit passed, in ms: a run
   ends within about 8.5 s whatever the Host does (opening.ts, waits). */
const cleanupLimit = 9000;

const none = 0;

// The report of a property that held in every run.
const allHeld = "";

// The run under way, so that a limit that passes in its middle can name it.
class Flight<Plan> {
  #current: InFlight<Plan> | "none" = "none";

  readonly #run: (plan: Plan) => Promise<readonly string[]>;

  public constructor(run: (plan: Plan) => Promise<readonly string[]>) {
    this.#run = run;
  }

  // What fast-check said when the limit passed, and the sequence in flight, once it cleaned up.
  public async interrupted(cause: unknown): Promise<string> {
    const flight = this.#current;

    if (flight === "none") {
      return describe(cause);
    }

    await within(cleanupLimit, flight.run, "late");

    return `${describe(cause)}\nThe sequence in flight when the limit passed:\n${stringify(flight.plan)}`;
  }

  // Runs a plan, and fails with all that went wrong in it.
  public async run(plan: Plan): Promise<void> {
    const running = this.#run(plan);

    this.#current = { plan, run: running };

    const problems = await running;

    if (problems.length > none) {
      throw new Error(problems.join("\n"));
    }
  }
}

const stressProperty = async <Plan>(
  plans: Readonly<Arbitrary<Plan>>,
  run: (plan: Plan) => Promise<readonly string[]>,
  limits: Limits,
): Promise<string> => {
  const flight = new Flight(run);

  try {
    const details = await check(
      asyncProperty(plans, async (plan) => {
        await flight.run(plan);
      }),
      {
        numRuns: limits.runs,
        plugins: [interruptAfterTimeLimit(limits.time, { failOnInterrupt: true })],
        verbose: VerbosityLevel.Verbose,
      },
    );

    const report = defaultReportMessage(details) ?? allHeld;

    return report === allHeld
      ? report
      : `${report}\n\nWhat went wrong in the shrunk sequence:\n${describe(details.errorInstance)}`;
  } catch (error) {
    const report = await flight.interrupted(error);

    return report;
  }
};

export { stressProperty };
