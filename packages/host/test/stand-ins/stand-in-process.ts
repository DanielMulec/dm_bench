import type { Call, Injected } from "./failures.ts";
import type {
  Decision,
  Done,
  Happening,
  HarnessProcess,
  Prompt,
  SessionPlace,
} from "@dm-bench/host";
import { failedWith, interruptFailing, thrownFor } from "./failures.ts";
import type { JsonValue } from "@dm-bench/contract";

/* One process of the stand-in Harness, for one Session. The test pushes what the process reports;
   the Host reads it through `happenings`, which ends, or fails, only when the test ends the
   process. Each call the Host makes is recorded, and each can be made to fail as the stand-in
   that opened the process planned, also the looks at the output: `happenings` itself and the
   iterator it gives can throw, and then the Host can never read the output. */

// What a process does when the Host interrupts its turn.
type OnInterrupt = "askThenEndTurn" | "endTurn" | "nothing";

// What a process does when the Host closes it.
type OnClose = "askThenEnd" | "end" | "never";

interface Behaviour {
  readonly onClose: OnClose;
  readonly onInterrupt: OnInterrupt;
}

/* An ask the process made, and whether it was late: its process ran no turn, or the Host had
   begun to stop that turn. The Host must refuse a late ask at once and never show it. */
interface Ask {
  readonly askId: string;
  readonly input: JsonValue;
  readonly late: boolean;
}

// Where the turn of the process is, as the process sees it.
type Turn = "none" | "running" | "stopping";

type Next =
  | { readonly error: string; readonly kind: "end" }
  | { readonly happening: Happening; readonly kind: "happening" };

// What the processes ask of the stand-in that opened them.
interface Owner {
  readonly behaviour: () => Behaviour;
  readonly failure: (call: Call) => Injected | "works";
}

const noError = "";

// A turn that ends without a failure; a failure may have empty words, as a Harness may give them.
const noFailure: unique symbol = Symbol("no failure");

// An output that does not flood.
const dry = "dry";

// The queue is cut back once half of it is read.
const half = 2;

const none = 0;

const pieceOf = (text: string): Next => ({
  happening: { text, type: "textPiece" },
  kind: "happening",
});

class StandInProcess implements HarnessProcess {
  public readonly place: SessionPlace;

  readonly #answers: { readonly askId: string; readonly decision: Decision }[] = [];

  readonly #prompts: Prompt[] = [];

  #closes = none;

  #ended = false;

  #interrupts = none;

  readonly #owner: Owner;

  /* What the process reported and the Host has not read yet: from `#read` on. Taking an item
     moves the index instead of shifting the array, which V8 does by moving every item after it
     once the array is long (above about 15,000 items), so that a burst would cost the square of
     its length. */
  readonly #queue: Next[] = [];

  #read = none;

  readonly #waiters: ((next: Next) => void)[] = [];

  // The interrupts that fail only when the test lets them.
  readonly #heldInterrupts: (() => void)[] = [];

  #asked = none;

  readonly #asks: Ask[] = [];

  #ending = false;

  // Whether the Host gave up reading the output before it ended.
  #givenUp = false;

  // Whether a look at the output threw, as planned: then the Host can never read it.
  #unreadable = false;

  // How many items of the output the Host has taken.
  #taken = none;

  // What the output always has waiting while it floods.
  #flood: Happening | typeof dry = dry;

  #turn: Turn = "none";

  public constructor(place: SessionPlace, owner: Owner) {
    this.place = place;
    this.#owner = owner;
  }

  // The output, unless a look at it fails as planned.
  public get happenings(): Readonly<AsyncIterable<Happening, "ended">> {
    this.#look("happenings");

    return { [Symbol.asyncIterator]: () => this.#iterator() };
  }

  // Whether a look at the output threw, so that the Host could never read it.
  public get unreadable(): boolean {
    return this.#unreadable;
  }

  public get answers(): readonly { readonly askId: string; readonly decision: Decision }[] {
    return [...this.#answers];
  }

  public get asks(): readonly Ask[] {
    return [...this.#asks];
  }

  public get closes(): number {
    return this.#closes;
  }

  // Whether the output has ended, which tells the Host that the process is gone.
  public get ended(): boolean {
    return this.#ended;
  }

  // Whether the output has been ended, by the test or by a close, read by the Host or not yet.
  public get ending(): boolean {
    return this.#ending;
  }

  // Whether the Host told the output that it reads no more.
  public get givenUp(): boolean {
    return this.#givenUp;
  }

  // How many items of the output the Host has taken so far.
  public get taken(): number {
    return this.#taken;
  }

  public get interrupts(): number {
    return this.#interrupts;
  }

  public get prompts(): readonly Prompt[] {
    return [...this.#prompts];
  }

  public answer(askId: string, decision: Decision): Done {
    const injected = this.#owner.failure("answer");

    if (injected !== "works") {
      return failedWith(injected);
    }

    this.#answers.push({ askId, decision });

    return { ok: true };
  }

  // Asks for a permission, as a Harness does, and gives the id it asked under.
  public ask(toolName: string, input: JsonValue = {}): string {
    this.#asked += 1;

    const askId = `ask-${this.#asked}`;

    this.#asks.push({ askId, input, late: this.#turn !== "running" });
    this.#push({ happening: { askId, input, toolName, type: "asked" }, kind: "happening" });

    return askId;
  }

  public close(): Done {
    const injected = this.#stopCalled("close");

    if (injected !== "works") {
      return failedWith(injected);
    }

    this.#closes += 1;
    this.#react(this.#owner.behaviour().onClose);

    return { ok: true };
  }

  // Ends the process's output, as when the process has ended; with an error, the output fails.
  public end(error = noError): void {
    this.#ending = true;
    this.#flood = dry;
    this.#turn = "none";
    this.#push({ error, kind: "end" });
  }

  // Ends the turn; with a failure, the turn ended with that failure.
  public endTurn(failure: string | typeof noFailure = noFailure): void {
    this.#turn = "none";
    this.#push({
      happening: failure === noFailure ? { type: "turnEnded" } : { failure, type: "turnEnded" },
      kind: "happening",
    });
  }

  /* From now on the output always has a piece of this text waiting, until the process ends: a
     Harness whose output never runs dry. */
  public flood(text: string): void {
    this.floodWith({ text, type: "textPiece" });
  }

  // From now on the output always has this happening waiting, until the process ends.
  public floodWith(happening: Happening): void {
    this.#flood = happening;

    const waiter = this.#waiters.shift();

    if (waiter) {
      waiter({ happening, kind: "happening" });
    }
  }

  public async interrupt(): Promise<Done> {
    const injected = this.#stopCalled("interrupt");

    if (injected === "works") {
      this.#interrupts += 1;
      this.#react(this.#owner.behaviour().onInterrupt);

      return { ok: true };
    }

    if (injected.how === "later") {
      await this.#held();

      throw new Error(injected.message);
    }

    const failed = await interruptFailing(injected);

    return failed;
  }

  public piece(text: string): void {
    this.#push(pieceOf(text));
  }

  /* Reports a happening as it is given, also one of the wrong shape that a Harness module which
     breaks its types passed off as a Happening (bad-reports.ts). */
  public report(happening: Happening): void {
    this.#push({ happening, kind: "happening" });
  }

  // Lets every interrupt that waits to fail (`later`) reject now.
  public rejectInterrupts(): void {
    for (const release of this.#heldInterrupts.splice(none)) {
      release();
    }
  }

  public send(prompt: Prompt): Done {
    const injected = this.#owner.failure("send");

    if (injected !== "works") {
      return failedWith(injected);
    }

    this.#prompts.push(prompt);
    this.#turn = "running";

    return { ok: true };
  }

  public withdraw(askId: string): void {
    this.#push({ happening: { askId, type: "withdrawn" }, kind: "happening" });
  }

  // The iterator of the output, unless it fails as planned.
  #iterator(): AsyncIterator<Happening, "ended"> {
    this.#look("iterate");

    return {
      next: async (): Promise<IteratorResult<Happening, "ended">> => {
        const result = await this.#next();

        return result;
      },
      // The Host gives up reading the output; the stand-in notes it and hands over nothing more.
      return: async (): Promise<IteratorResult<Happening, "ended">> => {
        this.#givenUp = true;

        const ended = await Promise.resolve({ done: true, value: "ended" } as const);

        return ended;
      },
    };
  }

  // A look at the output throws when the stand-in planned it to fail.
  #look(look: "happenings" | "iterate"): void {
    const injected = this.#owner.failure(look);

    if (injected !== "works") {
      this.#unreadable = true;
      thrownFor(injected);
    }
  }

  // The next thing the process reports, as soon as the test has pushed it.
  async #arrival(): Promise<Next> {
    const { promise, resolve } = Promise.withResolvers<Next>();

    this.#waiters.push(resolve);

    const next = await promise;

    return next;
  }

  async #held(): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<"released">();

    this.#heldInterrupts.push(() => {
      resolve("released");
    });
    await promise;
  }

  async #next(): Promise<IteratorResult<Happening, "ended">> {
    if (this.#ended) {
      return { done: true, value: "ended" };
    }

    const next =
      this.#waiting() ??
      (this.#flood === dry ? await this.#arrival() : { happening: this.#flood, kind: "happening" });

    if (next.kind === "happening") {
      this.#taken += 1;

      return { done: false, value: next.happening };
    }

    this.#ended = true;

    if (next.error !== noError) {
      throw new Error(next.error);
    }

    return { done: true, value: "ended" };
  }

  #push(next: Next): void {
    const waiter = this.#waiters.shift();

    if (waiter) {
      waiter(next);
    } else {
      this.#queue.push(next);
    }
  }

  /* The next item the Host has not read, taken from the queue. Each item costs the same on
     average however long the queue is: the queue is cut back only once at least half of it is
     read, which costs as many moves as items are left, fewer than those read since the last cut. */
  #waiting(): Next | undefined {
    const next = this.#queue[this.#read];

    if (next) {
      this.#read += 1;

      if (this.#read * half >= this.#queue.length) {
        this.#queue.splice(none, this.#read);
        this.#read = none;
      }
    }

    return next;
  }

  // The Host calls to stop the turn or the process: an ask in the turn from now on is late.
  #stopCalled(call: "close" | "interrupt"): Injected | "works" {
    if (this.#turn === "running") {
      this.#turn = "stopping";
    }

    return this.#owner.failure(call);
  }

  #react(reaction: OnClose | OnInterrupt): void {
    if (reaction === "askThenEnd" || reaction === "askThenEndTurn") {
      this.ask("Write");
    }

    if (reaction === "end" || reaction === "askThenEnd") {
      this.end();
    }

    if (reaction === "endTurn" || reaction === "askThenEndTurn") {
      this.endTurn();
    }
  }
}

export { StandInProcess };

export type { Behaviour, OnClose, OnInterrupt, Owner };
