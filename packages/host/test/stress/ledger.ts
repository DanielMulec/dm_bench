import { outcomeOf } from "#test/outcome.ts";
import { within } from "#test/host/steps.ts";

/* The work a run of the stress test started and did not await: the actions do not wait for the
   Host's answers, and the runner waits for all of them at the end, within a limit. The ledger
   keeps what went wrong as problems, in words, so that a failed run says each of them. */

// What a thrown value says, in words.
const describe = (cause: unknown): string =>
  cause instanceof Error ? cause.message : JSON.stringify(cause);

const none = 0;

const ignore = (): void => {
  // A work whose value the run does not look at: only that it ended counts.
};

class Ledger {
  readonly #problems: string[] = [];

  // The labels of the work not ended yet, by the number it was tracked under.
  readonly #open = new Map<number, string>();

  readonly #ending: Promise<void>[] = [];

  #tracked = none;

  public get problems(): readonly string[] {
    return [...this.#problems];
  }

  public problem(text: string): void {
    this.#problems.push(text);
  }

  // A connection the Host refused is a problem unless stop() was called.
  public refused(label: string, stopCalled: boolean): void {
    if (!stopCalled) {
      this.#problems.push(`${label}: the Host refused a connection while it served.`);
    }
  }

  // Waits until every work tracked so far has ended, and names the ones that did not.
  public async settled(limit: number): Promise<void> {
    const all = Promise.all(this.#ending);

    const outcome = await within(limit, all, "late");

    if (outcome === "late") {
      this.#problems.push(
        `No outcome within ${limit} ms for: ${[...this.#open.values()].join("; ")}`,
      );
    }
  }

  public track<Value>(
    label: string,
    work: Readonly<Promise<Value>>,
    seen: (value: Value) => void = ignore,
  ): void {
    const number = this.#tracked;

    this.#tracked += 1;
    this.#open.set(number, label);
    this.#ending.push(this.#watch(number, work, seen));
  }

  async #watch<Value>(
    number: number,
    work: Readonly<Promise<Value>>,
    seen: (value: Value) => void,
  ): Promise<void> {
    const outcome = await outcomeOf(work);
    const label = this.#open.get(number);

    this.#open.delete(number);

    if (outcome.ok) {
      seen(outcome.value);
    } else {
      this.#problems.push(`${label}: the test Client failed: ${describe(outcome.error)}`);
    }
  }
}

export { Ledger, describe };
