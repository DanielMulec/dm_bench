import { clearInterval, clearTimeout, setInterval, setTimeout } from "node:timers";
import type { ZodSafeParseResult } from "zod";
import { describe } from "#host/described.ts";
import { setImmediate as turnOfTheLoop } from "node:timers/promises";

/* The one place where the Host starts work that takes time: a call that settles later, the
   reading of a stream (a Harness process's output, the server's and the sockets' events), a time
   limit, the heartbeat, and the promises the Host hands to its caller. Everywhere else the Host
   only takes events, one at a time, and never waits (CODING_STANDARDS.md, "One place starts
   background work").

   This place owns the failures of that work. A work that rejects comes back as an outcome, never
   as an unhandled rejection; a callback that throws is reported. It keeps count of the work that
   has not settled, so that the Host's stop can wait for it, within a limit, and name what was
   left. */

type Settled<Value> =
  | { readonly ok: true; readonly value: Readonly<Value> }
  | { readonly ok: false; readonly reason: string };

// A promise the Host hands out, and the function that settles it.
interface Pending<Value> {
  readonly promise: Promise<Value>;
  readonly settle: (value: Value) => void;
}

type Cancel = () => void;

// A work under way, the name it is reported under, and where its outcome goes.
interface Job<Value> {
  readonly name: string;
  readonly settled: (outcome: Settled<Value>) => void;
  readonly work: Readonly<Promise<Value>>;
}

// A stream to read, and where each of its items and its end go.
interface Reading<Item> {
  readonly each: (item: Readonly<Item>) => void;
  readonly ended: (outcome: Settled<"ended">) => void;
  readonly items: () => Readonly<AsyncIterable<Item>>;
  readonly name: string;
}

// What a library promises an item is: a Zod schema of it, as far as checking an item goes.
interface Promised<Item> {
  readonly safeParse: (
    cause: unknown,
    options?: { readonly reportInput?: boolean },
  ) => ZodSafeParseResult<Item>;
}

/* A stream whose items the Host does not take as they are typed, and what each item is promised
   to be: a library's that types its items as `any`, or a Harness's reports. `each` gets what the
   check gives. Node's objects in it cannot be readonly, and decision 24 of
   docs/rule-decisions.md allows five of their types as parameters here and in connections/. */
interface Hearing<Item> extends Omit<Reading<Item>, "each" | "items"> {
  readonly each: (heard: Item) => void;
  readonly items: () => Readonly<AsyncIterable<unknown>>;
  readonly promised: Promised<Item>;
}

// A tick of a repeated timer that comes this many intervals late counts as late.
const lateAfter = 1.5;

const firstId = 0;

/* How many items of one stream the Host takes in a row before it gives the event loop a turn.
   Items that already wait come one microtask after another, and without a turn of the loop no
   Client's frame, pong, time limit or stop would be taken until the stream runs dry, which a
   Harness that floods never does. The number is chosen for the hold: measured with pieces of
   text, 100 items hold the thread about 3 ms with one attached Client and about 10 ms with ten,
   within one frame of a Client's screen, and the turns cost no measurable time over a burst of
   20,000 pieces. A count and not a clock, so that the same items always take the same turns. */
const itemsBeforeATurn = 100;

const noItems = 0;

const anItem = 1;

const pending = <Value>(): Pending<Value> => {
  const { promise, resolve } = Promise.withResolvers<Value>();

  return { promise, settle: resolve };
};

// A stream being read, and whether the Host has given up reading it.
interface Stream<Item> {
  readonly givenUp: () => boolean;
  readonly items: Readonly<AsyncIterator<Item>>;
}

// Tells a stream that it is read no more; a stream without `return` needs no telling.
const tellGivenUp = async <Item>(items: Readonly<AsyncIterator<Item>>): Promise<"told"> => {
  await items.return?.();

  return "told";
};

const read = async <Item>(
  reading: Reading<Item>,
  stream: Readonly<Stream<Item>>,
  deliver: (step: () => void) => void,
): Promise<"ended"> => {
  let inARow = noItems;

  // Leaving the loop early tells the stream that it is read no more (its `return`).
  for await (const item of { [Symbol.asyncIterator]: () => stream.items }) {
    if (stream.givenUp()) {
      break;
    }

    deliver(() => {
      reading.each(item);
    });
    inARow += anItem;

    if (inARow === itemsBeforeATurn) {
      inARow = noItems;
      await turnOfTheLoop();
    }
  }

  return "ended";
};

class Background {
  readonly #names = new Map<number, string>();

  // How to give up each stream that is still read, by the id of its work.
  readonly #readings = new Map<number, () => void>();

  readonly #report: (message: string) => void;

  readonly #tasks = new Map<number, Promise<void>>();

  readonly #timers = new Map<number, Cancel>();

  #nextTask = firstId;

  #nextTimer = firstId;

  public constructor(report: (message: string) => void) {
    this.#report = report;
  }

  // Calls `fire` once after `ms`, unless cancelled first.
  public after(ms: number, fire: () => void): Cancel {
    const id = this.#timerId();

    const timer = setTimeout(() => {
      this.#timers.delete(id);
      this.#deliver("a time limit", fire);
    }, ms);

    return this.#keep(id, () => {
      clearTimeout(timer);
    });
  }

  /* Ends every timer that is still set and gives up every stream that is still read, so that
     nothing of the Host keeps running once it has stopped. A stream given up is told so, and no
     item of it is taken any more. */
  public end(): void {
    for (const cancel of this.#timers.values()) {
      cancel();
    }

    for (const giveUp of this.#readings.values()) {
      giveUp();
    }
  }

  /* Calls `tick` every `ms` until cancelled. A tick that comes much later than its interval (the
     Mac slept, or the Host's thread was held up) is marked late. */
  public repeat(ms: number, tick: (late: boolean) => void): Cancel {
    let last = performance.now();

    const timer = setInterval(() => {
      const now = performance.now();
      const late = now - last > ms * lateAfter;

      last = now;
      this.#deliver("the heartbeat", () => {
        tick(late);
      });
    }, ms);

    return this.#keep(this.#timerId(), () => {
      clearInterval(timer);
    });
  }

  /* Reads every item of a stream in order, handing each to `each` as a step of its own, and
     tells `ended` how the stream ended: by its end, or by a failure. For a stream given up at the
     stop, `ended` is not called. A stream that floods does not hold the Host: other events take
     their turn between its items (itemsBeforeATurn). */
  public read<Item>(reading: Reading<Item>): void {
    const id = this.#nextTask;
    const items = reading.items()[Symbol.asyncIterator]();
    let givenUp = false;

    this.#readings.set(id, () => {
      givenUp = true;
      this.#readings.delete(id);
      this.#own({
        name: `the end of ${reading.name}`,
        settled: () => {
          // The stream was given up at the end of the Host's stop; how it ends concerns no one.
        },
        work: tellGivenUp(items),
      });
    });

    this.#own({
      name: reading.name,
      settled: (outcome) => {
        this.#readings.delete(id);

        // A stream given up at the end of the Host's stop ends for no one: nothing is left to tell.
        if (!givenUp) {
          reading.ended(outcome);
        }
      },
      work: read(reading, { givenUp: () => givenUp, items }, (step) => {
        this.#deliver(reading.name, step);
      }),
    });
  }

  /* Reads a stream of Node's or the WebSocket library's events, which type their items as `any`,
     or a Harness's reports: each item is checked against what it is promised to be before `each`
     gets it. */
  public hear<Item>({ each, ended, items, name, promised }: Hearing<Item>): void {
    this.read({
      each: (item) => {
        const heard = promised.safeParse(item);

        // Guards against a library that hands over what it never promised: reported, not taken.
        if (heard.success) {
          each(heard.data);
        } else {
          this.#report(`${name} gave something the Host could not read.`);
        }
      },
      ended,
      items,
      name,
    });
  }

  // Waits for a work that settles later and tells `settled` its outcome.
  public run<Value>(job: Job<Value>): void {
    this.#own(job);
  }

  /* Waits until every work has settled, at most `limit` milliseconds, and tells `settled` the
     names of the works that had not settled by then. */
  public settle(limit: number, settled: (unsettled: readonly string[]) => void): void {
    const ids = [...this.#tasks.keys()];
    const allSettled = Promise.all(this.#tasks.values());
    const limitPassed = pending<"limit">();

    const cancel = this.after(limit, () => {
      limitPassed.settle("limit");
    });

    this.#own({
      name: "the wait for the background work",
      settled: () => {
        cancel();
        settled(this.#namesOf(ids));
      },
      work: Promise.race([allSettled, limitPassed.promise]),
    });
  }

  #deliver(name: string, step: () => void): void {
    try {
      step();
    } catch (error) {
      this.#report(`A step after ${name} failed: ${describe(error)}`);
    }
  }

  // Keeps a timer's cancel until it is cancelled, so that `end` can end it.
  #keep(id: number, clear: () => void): Cancel {
    const cancel = (): void => {
      clear();
      this.#timers.delete(id);
    };

    this.#timers.set(id, cancel);

    return cancel;
  }

  // The names of the works with these ids that have not settled.
  #namesOf(ids: readonly number[]): readonly string[] {
    return ids.flatMap((id) => {
      const name = this.#names.get(id) ?? "";

      return name === "" ? [] : [name];
    });
  }

  #own<Value>(job: Job<Value>): void {
    const id = this.#nextTask;

    this.#nextTask += 1;
    this.#names.set(id, job.name);
    this.#tasks.set(id, this.#settle(id, job));
  }

  async #settle<Value>(id: number, { name, settled, work }: Job<Value>): Promise<void> {
    let outcome: Settled<Value> = { ok: false, reason: `${name} did not settle.` };

    try {
      outcome = { ok: true, value: await work };
    } catch (error) {
      outcome = { ok: false, reason: describe(error) };
    }

    this.#tasks.delete(id);
    this.#names.delete(id);
    this.#deliver(name, () => {
      settled(outcome);
    });
  }

  #timerId(): number {
    this.#nextTimer += 1;

    return this.#nextTimer;
  }
}

export { Background, pending };

export type { Cancel, Promised, Settled };
