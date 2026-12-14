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

  #asked = none;

  // How many of the asks the Host has read.
  #read = none;

  /* The ids for which the Harness got an allow and a deny, in either order, with no new ask under
     that id between them: the Host decided one ask both ways. Two asks under one id that wait
     together may each get a deny. Growth: quadratic in the asks and answers of the process, in
     the tests only. */
  public get answeredBothWays(): readonly string[] {
    return this.#moments.flatMap(({ askId, what }, at) => {
      const before = this.#moments.slice(first, at).filter((moment) => moment.askId === askId);
      const lastAsk = before.findLastIndex((moment) => moment.what === "asked");
      const since = before.slice(lastAsk + one).map((moment) => moment.what);
      const otherWay = what === "allow" ? "deny" : "allow";

      return what !== "asked" && since.includes(otherWay) ? [askId] : [];
    });
  }

  public all(): readonly Ask[] {
    return [...this.#asks];
  }

  public answered(askId: string, decision: "allow" | "deny"): void {
    this.#moments.push({ askId, what: decision });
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

  /* The Host reads the next ask, while the process runs a turn or not. The Host reads the asks in
     the order they were made, so the next one is the one after those it read: an id the process
     asked under twice cannot mix up the two. */
  public read(inATurn: boolean): void {
    const ask = this.#asks[this.#read];

    if (ask) {
      this.#asks[this.#read] = { ...ask, late: ask.late && !inATurn };
      this.#read += one;
    }
  }
}

export { Asks };

export type { Ask };
