import type { Decision } from "@dm-bench/host";
import type { JsonValue } from "@dm-bench/contract";

/* An ask a process of the stand-in made, and whether it was late: its process ran no turn, or
   the Host had begun to stop that turn, when it asked, and no new turn had begun by the time the
   Host read it. The Host must refuse a late ask at once and never show it. An ask made between
   two turns that the Host reads only after it sent the next prompt, because other items stood
   before it in the output, reaches the Host in a running turn: the Host cannot tell it from an
   ask of that turn, and takes it as one (ADR 0012: a request is judged when it arrives). */
interface Ask {
  readonly askId: string;
  readonly input: JsonValue;
  readonly late: boolean;
}

const none = 0;

const one = 1;

const first = 0;

/* What the Host took from the output, as far as the asks are concerned: an ask, the end of a turn,
   which ends what waited in it, a withdrawal, or something else. */
type Taken =
  | { readonly happening: { readonly askId: string }; readonly kind: "withdraw" }
  | { readonly kind: "ask" | "happening" | "turnEnd" };

/* The decisions the Host should never have given: an allow and a deny for one ask, and an allow in
   a turn in which the Harness had got one deny for two or more asks under that id, which it cannot
   tell apart, so that the allow may reach an ask the user was told was denied. */
interface WrongDecisions {
  readonly allowedAfterDeniedTogether: readonly string[];
  readonly answeredBothWays: readonly string[];
}

// What happened to one id: the process asked under it, or the Host answered it.
interface Moment {
  readonly askId: string;
  readonly what: "allow" | "asked" | "deny";
}

/* The asks of one process, in the order it made them, and each ask and answer in the order they
   came, so that a test can see one ask decided both ways, such as an allow that followed a deny. */
class Asks {
  readonly #asks: Ask[] = [];

  readonly #moments: Moment[] = [];

  // For each id, how many of the asks under it the Host has read and no answer has reached yet.
  readonly #waiting = new Map<string, number>();

  // The ids that got one deny in this turn while two or more asks the Host had read waited under each.
  readonly #deniedTogether = new Set<string>();

  readonly #allowedAfterDeniedTogether: string[] = [];

  #asked = none;

  // How many of the asks the Host has read.
  #readSoFar = none;

  // Each answer the Host gave, in order.
  public get answers(): readonly { readonly askId: string; readonly decision: Decision }[] {
    return this.#moments.flatMap(({ askId, what }) =>
      what === "asked" ? [] : [{ askId, decision: what }],
    );
  }

  public get wrongDecisions(): WrongDecisions {
    return {
      allowedAfterDeniedTogether: [...this.#allowedAfterDeniedTogether],
      answeredBothWays: this.#answeredBothWays(),
    };
  }

  public all(): readonly Ask[] {
    return [...this.#asks];
  }

  // An answer reaches every ask under its id that the Host has read.
  public answered(askId: string, decision: "allow" | "deny"): void {
    this.#moments.push({ askId, what: decision });

    if (decision === "allow" && this.#deniedTogether.has(askId)) {
      this.#allowedAfterDeniedTogether.push(askId);
    }

    if (decision === "deny" && (this.#waiting.get(askId) ?? none) > one) {
      this.#deniedTogether.add(askId);
    }

    this.#waiting.delete(askId);
  }

  // The id of a new ask, or `again` that of the newest one.
  public idFor(again: boolean): string {
    this.#asked += again ? none : one;

    return `ask-${this.#asked}`;
  }

  public made(ask: Ask): void {
    this.#asks.push(ask);
    this.#moments.push({ askId: ask.askId, what: "asked" });
  }

  // The Host took this from the output, while the process ran a turn or not.
  public took(taken: Taken, inATurn: boolean): void {
    if (taken.kind === "ask") {
      this.#read(inATurn);
    } else if (taken.kind === "turnEnd") {
      this.#waiting.clear();
      this.#deniedTogether.clear();
    } else if (taken.kind === "withdraw") {
      this.#waiting.delete(taken.happening.askId);
    }
  }

  /* The Host reads the next ask. The Host reads the asks in the order they were made, so the next
     one is the one after those it read: an id the process asked under twice cannot mix up the two. */
  #read(inATurn: boolean): void {
    const ask = this.#asks[this.#readSoFar];

    if (ask) {
      this.#asks[this.#readSoFar] = { ...ask, late: ask.late && !inATurn };
      this.#readSoFar += one;
      this.#waiting.set(ask.askId, (this.#waiting.get(ask.askId) ?? none) + one);
    }
  }

  /* The ids for which the Harness got an allow and a deny, in either order, with no new ask under
     that id between them: the Host decided one ask both ways. Two asks under one id that wait
     together may each get a deny. Growth: quadratic in the asks and answers of the process, in
     the tests only. */
  #answeredBothWays(): readonly string[] {
    return this.#moments.flatMap(({ askId, what }, at) => {
      const before = this.#moments.slice(first, at).filter((moment) => moment.askId === askId);
      const lastAsk = before.findLastIndex((moment) => moment.what === "asked");
      const since = before.slice(lastAsk + one).map((moment) => moment.what);
      const otherWay = what === "allow" ? "deny" : "allow";

      return what !== "asked" && since.includes(otherWay) ? [askId] : [];
    });
  }
}

export { Asks };

export type { Ask, WrongDecisions };
