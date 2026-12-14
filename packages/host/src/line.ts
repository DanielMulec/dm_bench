import { describe } from "./described.ts";

/* The one line of events. Everything that reaches the Host is taken here as one step, one at a
   time: a frame from a Client, a connection that opens or goes, what the Harness reports, a time
   limit, the call that stops the Host. A step never waits, and no step starts while another
   runs: an event that arrives or is raised during a step waits at the end of the line and is
   taken when the step has returned. So no change of state is ever half done when the next event
   looks at it.

   The line owns the failures of its steps: a step that throws is a defect of the Host, which is
   reported, and the line goes on with the next. */

type Step = () => void;

class Line {
  readonly #report: (message: string) => void;

  readonly #waiting: Step[] = [];

  #taking = false;

  public constructor(report: (message: string) => void) {
    this.#report = report;
  }

  public take(step: Step): void {
    this.#waiting.push(step);

    if (this.#taking) {
      return;
    }

    this.#taking = true;

    for (let next = this.#waiting.shift(); next; next = this.#waiting.shift()) {
      this.#run(next);
    }

    this.#taking = false;
  }

  #run(step: Step): void {
    try {
      step();
    } catch (error) {
      this.#report(`A step of the Host failed: ${describe(error)}`);
    }
  }
}

export { Line };
