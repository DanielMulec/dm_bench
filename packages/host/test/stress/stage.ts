import type { Decision, StopReport } from "@dm-bench/host";
import { Ledger } from "./ledger.ts";
import type { Named } from "./slots.ts";
import type { SessionState } from "@dm-bench/contract";
import { Slots } from "./slots.ts";
import type { StageParts } from "./opening.ts";
import type { StandInProcess } from "#test/stand-ins/stand-in-process.ts";
import { Upgrades } from "./upgrades.ts";
import { waits } from "./opening.ts";
import { within } from "#test/host/steps.ts";

/* The world of one run of the stress test, as the run's steps and its end see it: the Host and
   the stand-in, the Sessions, the observer, the generated Clients and the upgrades begun by hand,
   the ledger of what the run did not wait for, and the failures the Host must report. Every wait
   of the sequence is under a limit of real time, and all of them together under one more, so
   that a Host that hangs fails the run with its sequence instead of stalling it. */

// An injected failure that never surfaces by itself: an interrupt that hangs, or that waits to fail.
const waitsToFail = (message: string): boolean =>
  message.endsWith(", hang)") || message.endsWith(", later)");

// The words the Host reports a thrown value with whose description throws: its own words are lost.
const undescribable = "Something was thrown that cannot be described.";

/* The words the Host reports a call with that gave back no result, also an iterator that is none:
   the stand-in's words never reach it. */
const noResult = "Something that is not a result was given back.";

/* A call that gave back no result. One whose parts throw when read is a throw with its words,
   but for an iterator, of which the Host reads only its `next`, which it lacks. */
const gaveNoResult = (message: string): boolean =>
  message.endsWith("(iterate, result)") ||
  message.endsWith("(iterate, giveThrowingParts)") ||
  (/, give[A-Za-z]+\)$/v.test(message) && !message.endsWith(", giveThrowingParts)"));

// The words the Host must report an injected failure with.
const reportedAs = (message: string): string => {
  if (message.endsWith(", throwUndescribable)") || message.endsWith(", throwRevoked)")) {
    return undescribable;
  }

  return gaveNoResult(message) ? noResult : message;
};

/* A request a generated Client sent about a Session, and its answer: "ok", the code of its
   failure, or connectionClosed when the answer was lost with the connection; with the state the
   Session had in that Client's view when the answer came, and whether stop() had been called. */
interface Answered {
  readonly code: string;
  readonly decision?: Decision;
  readonly method: "answerPermission" | "sendPrompt" | "stopTurn";
  readonly requestId?: string;
  readonly sessionId: string;
  readonly state: SessionState | "unknown";
  readonly stopCalled: boolean;
}

const none = 0;

const one = 1;

// How long the cleanup waits for the closes and for the Host's stop, in ms.
const cleanupLimit = 2000;

class Stage {
  public readonly ledger: Readonly<Ledger> = new Ledger();

  public readonly parts: StageParts;

  public readonly slots: Readonly<Slots>;

  public readonly upgrades: Readonly<Upgrades>;

  // The Clients the end of a run connects, which the run closes as it closes the others.
  readonly #adopted: Named[] = [];

  readonly #deadline = Date.now() + waits.sequence;

  readonly #answered: Answered[] = [];

  readonly #expected: string[] = [];

  readonly #failures: string[] = [];

  // The interrupts that waited to fail and were let fail before stop() was called.
  readonly #released = new Set<string>();

  // The processes whose end the Host had read when its stop's report came.
  #endedAtTheReport: Readonly<ReadonlySet<Readonly<StandInProcess>>> = new Set();

  // The reports the Host could not read that the stand-in made before the stop had ended.
  #misreports = none;

  #stopping: Promise<StopReport> | "serving" = "serving";

  #stopped = false;

  public constructor(parts: StageParts) {
    const common = {
      ledger: this.ledger,
      stopCalled: (): boolean => this.stopCalled,
      url: parts.host.url,
    };

    this.parts = parts;
    this.upgrades = new Upgrades(common);
    this.slots = new Slots(
      {
        ...common,
        wait: async <Value>(
          work: Readonly<Promise<Value>>,
          label: string,
        ): Promise<Value | "late"> => {
          const outcome = await this.wait(work, label);

          return outcome;
        },
      },
      parts.clients,
      parts.sessionIds,
    );
  }

  /* The failures that must be reported: each failure the stand-in injected, except an interrupt
     that never failed after all, and each failure it reported in words of the run's own. */
  public get expected(): readonly string[] {
    const injected = this.parts.standIn.injected
      .filter((message) => !waitsToFail(message))
      .map((message) => reportedAs(message));

    return [...injected, ...this.#released, ...this.#expected];
  }

  // The words of the failed answers the Clients got.
  public get failures(): readonly string[] {
    return [...this.#failures];
  }

  // The processes whose end the Host had read when its stop's report came; empty before it.
  public get endedAtTheReport(): Readonly<ReadonlySet<Readonly<StandInProcess>>> {
    return this.#endedAtTheReport;
  }

  // How many reports the Host must have named as reports it could not read.
  public get misreports(): number {
    return this.#misreports;
  }

  public get stopCalled(): boolean {
    return this.#stopping !== "serving";
  }

  // Ends every upgrade begun by hand, closes every test Client and stops the Host, within a limit.
  public async close(): Promise<void> {
    const clients = await this.clients();
    const upgrades = await this.upgrades.all();

    for (const upgrading of upgrades) {
      upgrading.end();
    }

    await within(
      cleanupLimit,
      Promise.all([
        ...clients.map(async ({ client }) => {
          await client.leave();
        }),
        this.stop(),
      ]),
      "late",
    );
  }

  // The requests the generated Clients sent about Sessions, with their answers.
  public get answered(): readonly Answered[] {
    return [...this.#answered];
  }

  public adopt(named: Named): void {
    this.#adopted.push(named);
  }

  // Calls stop() once; the run waits for its report at the end.
  public beginStop(): void {
    if (this.#stopping === "serving") {
      this.#stopping = this.#stop();
    }
  }

  /* The test Clients that the run holds: the observer, every generated Client that has not left,
     and those the end of the run connected. */
  public async clients(): Promise<readonly Named[]> {
    const observer = {
      client: this.parts.observer,
      name: "the observer",
      sessions: new Set(this.parts.sessionIds),
    };

    const generated = await this.slots.named();

    return [observer, ...generated, ...this.#adopted];
  }

  // A failure the stand-in reports in the run's words, which the Host must report unless it stopped.
  public expect(message: string): void {
    if (!this.#stopped) {
      this.#expected.push(message);
    }
  }

  // The stand-in made a report the Host cannot read, which the Host must report unless it stopped.
  public misreported(): void {
    if (!this.#stopped) {
      this.#misreports += one;
    }
  }

  public answer(answered: Answered): void {
    this.#answered.push(answered);
  }

  public keepFailure(message: string): void {
    this.#failures.push(message);
  }

  /* The last process of a Session whose output goes on, if it has one; an output the Host could
     not read does not go on for it. */
  public processOf(sessionId: string): Readonly<StandInProcess> | "none" {
    const process =
      this.parts.standIn.processes.findLast(({ place }) => place.sessionId === sessionId) ?? "none";

    return process === "none" || process.ending || process.unreadable ? "none" : process;
  }

  // Lets every interrupt that waits to fail reject now.
  public releaseInterrupts(): void {
    for (const process of this.parts.standIn.processes) {
      process.rejectInterrupts();
    }

    const later = this.parts.standIn.injected.filter((message) => message.endsWith(", later)"));

    for (const message of this.stopCalled ? [] : later) {
      this.#released.add(message);
    }
  }

  public sessionId(session: number): string {
    return this.parts.sessionIds[session] ?? "no-such-session";
  }

  // Calls stop() if it was not called yet, and gives its report.
  public async stop(): Promise<StopReport> {
    if (this.#stopping === "serving") {
      this.#stopping = this.#stop();
    }

    const report = await this.#stopping;

    return report;
  }

  // Waits within the limit for one thing, and within what is left of the sequence's limit.
  public async wait<Value>(work: Readonly<Promise<Value>>, label: string): Promise<Value | "late"> {
    const limit = Math.max(none, Math.min(waits.one, this.#deadline - Date.now()));
    const outcome = await within(limit, work, "late" as const);

    if (outcome === "late") {
      this.ledger.problem(`No outcome within ${limit} ms for: ${label}`);
    }

    return outcome;
  }

  async #stop(): Promise<StopReport> {
    const report = await this.parts.host.stop();

    this.#stopped = true;
    this.#endedAtTheReport = new Set(this.parts.standIn.processes.filter(({ ended }) => ended));

    return report;
  }
}

export { Stage };

export type { Answered };
