import type { Answer, Upgrading } from "#test/host/knock.ts";
import type { Ledger } from "./ledger.ts";
import { beginUpgrade } from "#test/host/knock.ts";
import { within } from "#test/host/steps.ts";

// How long a begin waits for its connection: the Host's answer is not waited for here.
const waitLimit = 400;

/* The upgrade requests that the run begins by hand and finishes some steps later, oldest first,
   so that an upgrade can be under way when the Host begins to stop. While the Host serves, one
   becomes a WebSocket; once stop() was called, it must be refused or its connection closed. */

interface UpgradeParts {
  readonly ledger: Readonly<Ledger>;
  readonly stopCalled: () => boolean;
  readonly url: string;
}

const beginOrRefused = async (url: string): Promise<Upgrading | "refused"> => {
  try {
    const upgrading = await beginUpgrade(url);

    return upgrading;
  } catch {
    return "refused";
  }
};

// The status with which the Host refuses an upgrade while it stops.
const stopping = 503;

// The Host's answer to an upgrade once its request is finished.
const finished = async (
  begun: Readonly<Promise<Upgrading | "refused">>,
): Promise<Answer | "refused"> => {
  const upgrading = await begun;

  if (upgrading === "refused") {
    return upgrading;
  }

  const answer = await upgrading.finish();

  return answer;
};

class Upgrades {
  // Every upgrade begun, so that the run can see each closed or end it.
  readonly #begun: Promise<Upgrading | "refused">[] = [];

  // The upgrades under way, oldest first.
  readonly #underWay = new Set<Promise<Upgrading | "refused">>();

  readonly #parts: UpgradeParts;

  public constructor(parts: UpgradeParts) {
    this.#parts = parts;
  }

  // Every upgrade begun that got a connection.
  public async all(): Promise<readonly Upgrading[]> {
    const begun = await Promise.all(this.#begun);

    return begun.filter((upgrading) => upgrading !== "refused");
  }

  /* Begins an upgrade: the run waits until its connection is open and its first line is sent,
     not for the Host's answer. */
  public async begin(label: string): Promise<void> {
    const upgrading = beginOrRefused(this.#parts.url);

    this.#underWay.add(upgrading);
    this.#begun.push(upgrading);
    this.#parts.ledger.track(label, upgrading, (begun) => {
      this.#judgeRefusal(label, begun === "refused");
    });
    await within(waitLimit, upgrading, "late");
  }

  // Finishes the oldest upgrade under way, if there is one.
  public finish(label: string): void {
    const oldest = this.#underWay.values().next();

    if (oldest.done === true) {
      return;
    }

    const begunAfterStop = this.#parts.stopCalled();

    this.#underWay.delete(oldest.value);
    this.#parts.ledger.track(label, finished(oldest.value), (answer) => {
      this.#judge(label, answer, begunAfterStop);
    });
  }

  /* An upgrade whose request was finished after stop() was called must not be let in; one that
     the Host refused or closed must be so only once stop() was called. */
  #judge(label: string, answer: Answer | "refused", begunAfterStop: boolean): void {
    if (answer === "refused" || answer.answer === "closed") {
      this.#judgeRefusal(label, true);
    } else if (answer.answer === "upgraded") {
      if (begunAfterStop) {
        this.#parts.ledger.problem(`${label}: the Host let an upgrade in after stop() was called.`);
      }
    } else if (answer.status !== stopping || !this.#parts.stopCalled()) {
      this.#parts.ledger.problem(`${label}: the Host refused an upgrade with ${answer.status}.`);
    }
  }

  #judgeRefusal(label: string, refused: boolean): void {
    if (refused && !this.#parts.stopCalled()) {
      this.#parts.ledger.problem(`${label}: the Host refused a connection while it served.`);
    }
  }
}

export { Upgrades };
