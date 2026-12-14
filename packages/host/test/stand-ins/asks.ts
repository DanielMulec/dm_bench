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

// The asks of one process, in the order it made them.
class Asks {
  readonly #asks: Ask[] = [];

  public all(): readonly Ask[] {
    return [...this.#asks];
  }

  public made(ask: Ask): void {
    this.#asks.push(ask);
  }

  /* The Host reads an ask, while the process runs a turn or not. Growth: linear in the asks of
     the process, for each ask the Host reads. */
  public read(askId: string, inATurn: boolean): void {
    const at = this.#asks.findIndex((ask) => ask.askId === askId);
    const ask = this.#asks[at];

    if (ask) {
      this.#asks[at] = { ...ask, late: ask.late && !inATurn };
    }
  }
}

export { Asks };

export type { Ask };
