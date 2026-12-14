import type { Behaviour, Owner } from "./stand-in-process.ts";
import type { Call, HowItFails, Injected } from "./failures.ts";
import type { Harness, HarnessProcess, SessionPlace } from "@dm-bench/host";
import { failedWith, withAnUnreadPart } from "./failures.ts";
import type { Result } from "@dm-bench/contract";
import { StandInProcess } from "./stand-in-process.ts";

/* The stand-in for a Harness that the tests write themselves (spec, "Substitution"). The test acts
   as the Harness through it: it pushes what a Harness reports, decides how each process answers
   an interrupt and a close, and makes the next call of a kind fail, by a throw, a failed result,
   or for an interrupt a rejection or a promise that never settles. Each injected failure carries
   a message of its own, so that a test can find it again where the Host reported it. Nothing
   here is a recording of Claude Code. */

// A process that ends its turn when interrupted and ends when closed.
const obliging: Behaviour = { onClose: "end", onInterrupt: "endTurn" };

// Injected failures are counted from one.
const firstCount = 1;

// A failure planned without words of its own is named by its count; its words may be empty.
const counted: unique symbol = Symbol("counted");

// A planned failure, and its words.
interface Planned {
  readonly how: HowItFails;
  readonly words: string | typeof counted;
}

class StandIn implements Harness, Owner {
  public readonly behaviour: () => Behaviour;

  readonly #injected: string[] = [];

  readonly #processes: StandInProcess[] = [];

  readonly #last = new Map<string, StandInProcess>();

  readonly #planned = new Map<Call, Planned[]>();

  #current: Behaviour;

  // Whether the stand-in fails as planned; switched off, every call works.
  #failing = true;

  public constructor(behaviour: Behaviour = obliging) {
    this.#current = behaviour;
    this.behaviour = (): Behaviour => this.#current;
  }

  // The messages of the failures injected so far, in order.
  public get injected(): readonly string[] {
    return [...this.#injected];
  }

  public get processes(): readonly Readonly<StandInProcess>[] {
    return [...this.#processes];
  }

  // From now on, every process answers an interrupt and a close this way.
  public behave(behaviour: Behaviour): void {
    this.#current = behaviour;
  }

  // From now on every call works, or fails as planned again.
  public failAsPlanned(failing: boolean): void {
    this.#failing = failing;
  }

  // Makes the next call of this kind fail in this way, with these words or with words that count it.
  public failNext(call: Call, how: HowItFails, words: string | typeof counted = counted): void {
    this.#planned.set(call, [...(this.#planned.get(call) ?? []), { how, words }]);
  }

  public failure(call: Call): Injected | "works" {
    const planned = this.#failing ? (this.#planned.get(call)?.shift() ?? "works") : "works";

    if (planned === "works") {
      return "works";
    }

    const { how, words } = planned;

    const message =
      words === counted
        ? `injected failure ${this.#injected.length + firstCount} (${call}, ${how})`
        : words;

    this.#injected.push(message);

    return { how, message };
  }

  // The process opened last for this Session.
  public last(sessionId: string): Readonly<StandInProcess> {
    const process = this.#last.get(sessionId);

    if (!process) {
      throw new Error(`The stand-in opened no process for Session ${sessionId}.`);
    }

    return process;
  }

  public open(place: SessionPlace): Result<HarnessProcess, "harnessUnavailable"> {
    const injected = this.failure("open");

    if (injected !== "works") {
      return failedWith(injected);
    }

    const process = new StandInProcess(place, this);

    this.#processes.push(process);
    this.#last.set(place.sessionId, process);

    return { ok: true, value: withAnUnreadPart(process) };
  }
}

export { StandIn };
