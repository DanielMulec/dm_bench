import { describe } from "./ledger.ts";
import { setTimeout as sleep } from "node:timers/promises";

/* The stress test's own recorders of rejections that nobody handled and of exceptions that
   nobody caught. Vitest reports neither once a test listens for them itself, so the run listens
   from its start to its end and fails with what it heard. */

// A rejection is called unhandled only after the turn it happened in, so the run waits a little.
const grace = 20;

class Recorders {
  readonly #heard: string[] = [];

  readonly #onException = (cause: unknown): void => {
    this.#heard.push(`An exception nobody caught: ${describe(cause)}`);
  };

  readonly #onRejection = (cause: unknown): void => {
    this.#heard.push(`A rejection nobody handled: ${describe(cause)}`);
  };

  public constructor() {
    process.on("uncaughtException", this.#onException);
    process.on("unhandledRejection", this.#onRejection);
  }

  // Stops listening, after a grace for what is still on its way, and gives what was heard.
  public async stop(): Promise<readonly string[]> {
    await sleep(grace);
    process.off("uncaughtException", this.#onException);
    process.off("unhandledRejection", this.#onRejection);

    return [...this.#heard];
  }
}

export { Recorders };
