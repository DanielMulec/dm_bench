import type {
  Decision,
  Done,
  Happening,
  HarnessProcess,
  Prompt,
  SessionPlace,
} from "@dm-bench/host";
import type { Failure, JsonValue } from "@dm-bench/contract";

/* One process of the stand-in Harness, for one Session. The test pushes what the process reports;
   the Host reads it through `happenings`, which ends, or fails, only when the test ends the
   process. Each call the Host makes is recorded, and each can be made to fail as the stand-in
   that opened the process planned. */

type Call = "answer" | "close" | "interrupt" | "open" | "send";

/* How a call fails: by a throw of an Error, of a text or of something else; by a failed result;
   and for an interrupt also by a rejection, by a promise that never settles, or by one that
   rejects only when the test lets it (`rejectInterrupt`). */
type HowItFails = "hang" | "later" | "reject" | "result" | "throw" | "throwOther" | "throwText";

// What a process does when the Host interrupts its turn.
type OnInterrupt = "askThenEndTurn" | "endTurn" | "nothing";

// What a process does when the Host closes it.
type OnClose = "askThenEnd" | "end" | "never";

interface Behaviour {
  readonly onClose: OnClose;
  readonly onInterrupt: OnInterrupt;
}

// A failure the stand-in injects into one call.
interface Injected {
  readonly how: HowItFails;
  readonly message: string;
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

interface Unavailable {
  readonly failure: Failure<"harnessUnavailable">;
  readonly ok: false;
}

const noError = "";

const none = 0;

// A call that fails by a throw throws; any other way gives the failed result.
const failedWith = ({ how, message }: Injected): Unavailable => {
  if (how === "throw") {
    throw new Error(message);
  }

  // A Harness may throw what is not an Error; the types of the stand-in cannot say so.
  if (how === "throwText" || how === "throwOther") {
    const thrown: unknown = how === "throwText" ? message : { message };

    throw thrown;
  }

  return { failure: { code: "harnessUnavailable", message }, ok: false };
};

// An interrupt that fails as planned: it never settles, rejects, throws, or gives a failed result.
const interruptFailing = async (injected: Injected): Promise<Done> => {
  if (injected.how === "hang") {
    const never = await Promise.withResolvers<Done>().promise;

    return never;
  }

  if (injected.how === "reject") {
    throw new Error(injected.message);
  }

  return failedWith(injected);
};

class StandInProcess implements HarnessProcess {
  public readonly happenings: Readonly<AsyncIterable<Happening, "ended">>;

  public readonly place: SessionPlace;

  readonly #answers: { readonly askId: string; readonly decision: Decision }[] = [];

  readonly #prompts: Prompt[] = [];

  #closes = none;

  #ended = false;

  #interrupts = none;

  readonly #owner: Owner;

  readonly #queue: Next[] = [];

  readonly #waiters: ((next: Next) => void)[] = [];

  // The interrupts that fail only when the test lets them.
  readonly #heldInterrupts: (() => void)[] = [];

  #asked = none;

  readonly #asks: Ask[] = [];

  #ending = false;

  #turn: Turn = "none";

  public constructor(place: SessionPlace, owner: Owner) {
    this.place = place;
    this.#owner = owner;
    this.happenings = {
      [Symbol.asyncIterator]: (): AsyncIterator<Happening, "ended"> => ({
        next: async (): Promise<IteratorResult<Happening, "ended">> => {
          const result = await this.#next();

          return result;
        },
      }),
    };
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
    this.#turn = "none";
    this.#push({ error, kind: "end" });
  }

  // Ends the turn; with a failure, the turn ended with that failure.
  public endTurn(failure = noError): void {
    this.#turn = "none";
    this.#push({
      happening: failure === noError ? { type: "turnEnded" } : { failure, type: "turnEnded" },
      kind: "happening",
    });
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
    this.#push({ happening: { text, type: "textPiece" }, kind: "happening" });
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

    const next = this.#queue.shift() ?? (await this.#arrival());

    if (next.kind === "happening") {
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

export { StandInProcess, failedWith };

export type { Behaviour, Call, HowItFails, Injected, Owner };
