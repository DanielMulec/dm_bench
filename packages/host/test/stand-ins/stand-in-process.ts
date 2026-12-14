import type { Call, Injected } from "./failures.ts";
import type {
  Decision,
  Done,
  Happening,
  HarnessProcess,
  Prompt,
  SessionPlace,
} from "@dm-bench/host";
import { failedWith, interruptFailing, lookFailing, withAnUnreadPart } from "./failures.ts";
import type { Ask } from "./asks.ts";
import { Asks } from "./asks.ts";
import type { JsonValue } from "@dm-bench/contract";
import { z } from "zod";

/* One process of the stand-in Harness, for one Session. The test pushes what the process reports;
   the Host reads it through `happenings`, which ends, or fails, only when the test ends the
   process. Each call the Host makes is recorded, and each can be made to fail as the stand-in
   that opened the process planned, also the looks at the output: `happenings` itself and the
   iterator it gives can throw, or the iterator be none, and then the Host can never read the
   output. */

// What a process does when the Host interrupts its turn.
type OnInterrupt = "askThenEndTurn" | "endTurn" | "nothing";

// What a process does when the Host closes it.
type OnClose = "askThenEnd" | "end" | "never";

interface Behaviour {
  readonly onClose: OnClose;
  readonly onInterrupt: OnInterrupt;
}

// Where the turn of the process is, as the process sees it.
type Turn = "none" | "running" | "stopping";

type Next =
  | { readonly error: string; readonly kind: "end" }
  | { readonly happening: Happening; readonly kind: "happening" | "turnEnd" }
  | { readonly askId: string; readonly happening: Happening; readonly kind: "ask" }
  | { readonly kind: "piece"; readonly text: string };

/* What the process handed over that bounds or fills a turn's text, in the order the Host took or
   called it: a piece pushed with `piece`, a prompt the Host sent, an end of a turn (also one that
   the Host cannot read), and the end of the output. */
type Handed = { readonly piece: string } | "end" | "send" | "turnEnd";

// What the processes ask of the stand-in that opened them.
interface Owner {
  readonly behaviour: () => Behaviour;
  readonly failure: (call: Call) => Injected | "works";
}

const noError = "";

/* What a Harness module that breaks its types could give as the output or its iterator, which its
   types still call so. */
const asOutput = z.custom<AsyncIterable<Happening, "ended">>();

const asIterator = z.custom<AsyncIterator<Happening, "ended">>();

// A turn that ends without a failure; a failure may have empty words, as a Harness may give them.
const noFailure: unique symbol = Symbol("no failure");

// An output that does not flood.
const dry = "dry";

// The queue is cut back once half of it is read.
const half = 2;

const none = 0;

// A piece pushed with `piece`, which the process keeps when the Host takes it.
const pieceOf = (text: string): Next => ({ kind: "piece", text });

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

  readonly #asks = new Asks();

  #ending = false;

  // Whether the Host gave up reading the output before it ended.
  #givenUp = false;

  // Whether a look at the output threw or gave what is none, as planned: then the Host can never read it.
  #unreadable = false;

  // How many items of the output the Host has taken.
  #taken = none;

  // What bounds or fills a turn's text, in the order the Host took or called it.
  readonly #handed: Handed[] = [];

  // What the output always has waiting while it floods.
  #flood: Happening | typeof dry = dry;

  #turn: Turn = "none";

  public constructor(place: SessionPlace, owner: Owner) {
    this.place = place;
    this.#owner = owner;
  }

  // The output, unless a look at it fails as planned.
  public get happenings(): Readonly<AsyncIterable<Happening, "ended">> {
    const failed = this.#look("happenings");

    return failed === "works"
      ? { [Symbol.asyncIterator]: () => this.#iterator() }
      : asOutput.parse(failed.given);
  }

  // Whether a look at the output threw or gave what is none, so that the Host could never read it.
  public get unreadable(): boolean {
    return this.#unreadable;
  }

  public get answers(): readonly { readonly askId: string; readonly decision: Decision }[] {
    return [...this.#answers];
  }

  public get asks(): readonly Ask[] {
    return this.#asks.all();
  }

  public get answeredBothWays(): readonly string[] {
    return this.#asks.answeredBothWays;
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

  /* The pieces pushed with `piece` that the Host has taken so far, the prompts it sent, the ends
     of turns it took and the end of the output, in that order; a flood's pieces are not kept, so
     that a flood costs the stand-in nothing. */
  public get handed(): readonly Handed[] {
    return [...this.#handed];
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
    this.#asks.answered(askId, decision);

    return { ok: true };
  }

  /* Asks for a permission, as a Harness does, and gives the id it asked under: a new one, or
     `again` the id of its newest ask. */
  public ask(toolName: string, input: JsonValue = {}, again = false): string {
    const askId = this.#asks.idFor(again);

    this.#asks.made({ askId, input, late: this.#turn !== "running" });
    this.#push({ askId, happening: { askId, input, toolName, type: "asked" }, kind: "ask" });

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
      kind: "turnEnd",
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
     breaks its types passed off as a Happening (bad-reports.ts), and says whether it ends the turn. */
  public report(happening: Happening, endsTurn = false): void {
    this.#push({ happening, kind: endsTurn ? "turnEnd" : "happening" });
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
    this.#handed.push("send");
    this.#turn = "running";

    return { ok: true };
  }

  public withdraw(askId: string): void {
    this.#push({ happening: { askId, type: "withdrawn" }, kind: "happening" });
  }

  /* The iterator of the output, unless it fails as planned: it throws, or gives something that
     is no iterator, as a Harness module that breaks its types could. */
  #iterator(): AsyncIterator<Happening, "ended"> {
    const failed = this.#look("iterate");

    if (failed !== "works") {
      return asIterator.parse(failed.given);
    }

    return withAnUnreadPart({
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
    });
  }

  /* A look at the output that the stand-in planned to fail: it throws, or gives what it gives
     in place of the output or its iterator. */
  #look(
    look: "happenings" | "iterate",
  ): { readonly given: ReturnType<typeof lookFailing> } | "works" {
    const injected = this.#owner.failure(look);

    if (injected === "works") {
      return injected;
    }

    this.#unreadable = true;

    return { given: lookFailing(injected, look) };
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

    if (next.kind !== "end") {
      return this.#handOver(next);
    }

    this.#ended = true;
    this.#handed.push("end");

    if (next.error !== noError) {
      throw new Error(next.error);
    }

    return { done: true, value: "ended" };
  }

  // The Host takes a happening; a piece pushed with `piece` is kept with its text.
  #handOver(next: Exclude<Next, { readonly kind: "end" }>): IteratorResult<Happening, "ended"> {
    this.#taken += 1;

    if (next.kind === "piece") {
      this.#handed.push({ piece: next.text });

      return { done: false, value: { text: next.text, type: "textPiece" } };
    }

    if (next.kind === "turnEnd") {
      this.#handed.push("turnEnd");
    }

    if (next.kind === "ask") {
      this.#asks.read(next.askId, this.#turn === "running");
    }

    return { done: false, value: next.happening };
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

export type { Behaviour, Handed, OnClose, OnInterrupt, Owner };
