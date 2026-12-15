import type { Background, Cancel } from "#host/background/background.ts";
import type { Happening, Harness, Prompt, SessionPlace } from "#host/harness/harness.ts";
import type {
  HappeningOf,
  ProcessHands,
  Reply,
  SessionHands,
  SessionOccurrence,
  StopOutcome,
} from "./hands.ts";
import type { OpenProcess, Opened } from "./open-process.ts";
import type { OpenRequest, PermissionRequest } from "./requests.ts";
import type { TextItem, Watcher } from "./conversation.ts";
import { takeSessionEvent, takeWithoutProcess } from "./dispatch.ts";
import { Conversation } from "./conversation.ts";
import type { HostLimits } from "#host/limits.ts";
import { Requests } from "./requests.ts";
import type { SessionPhase } from "#host/lifecycle/session-phases.ts";
import { clientStates } from "#host/lifecycle/session-phases.ts";
import { openProcess } from "./open-process.ts";

/* One Session as the Host holds it: its phase in the lifecycle table, its conversation, its
   Harness process, the permission requests of its turn and the stops it waits for. It takes
   every event through its table; the acts of the table change it through the hands below. */

// What the Host gives a Session to work with.
interface SessionContext {
  readonly background: Readonly<Background>;
  readonly harness: Harness;
  readonly limits: HostLimits;
  readonly place: SessionPlace;
  // Puts an event for this Session at the end of the Host's line.
  readonly raise: (occurrence: SessionOccurrence) => void;
  readonly report: (message: string) => void;
  // Called after each event that leaves the Session settled for the Host's stop.
  readonly settled: () => void;
  // Whether no Client can be shown a failure any more, because the Host closes its connections.
  readonly unseen: () => boolean;
}

const first = 0;

// Whether the turn runs, and its text item once its first piece has come.
interface Turn {
  readonly runs: boolean;
  readonly text: TextItem | "none";
}

type Happenings = { readonly [Type in Happening["type"]]: HappeningOf<Type> };

type Translations = {
  readonly [Type in Happening["type"]]: (happening: Happenings[Type]) => SessionOccurrence;
};

// What the Harness reports, as the event of the Session's table that each report is.
const translations: Translations = {
  asked: (payload) => ({ event: "asked", payload }),
  textPiece: (payload) => ({ event: "textPiece", payload }),
  turnEnded: (payload) => ({ event: "turnEnded", payload }),
  withdrawn: (payload) => ({ event: "withdrawn", payload }),
};

const occurrenceOf = <Type extends Happening["type"]>(
  happening: Happenings[Type] & { readonly type: Type },
): SessionOccurrence => translations[happening.type](happening);

// A Session whose process is open: only then do the acts that need the process run.
const hasProcess = (session: SessionHands): session is ProcessHands => session.process !== "none";

class Session implements SessionHands {
  public readonly limits: HostLimits;

  public readonly requests: Readonly<Requests> = new Requests();

  readonly #context: SessionContext;

  readonly #conversation: Conversation;

  readonly #limitTimers: Cancel[] = [];

  readonly #waiting: Reply<"stopTurn">[] = [];

  #phase: SessionPhase = "noProcess";

  #process: Readonly<OpenProcess> | "none" = "none";

  #requested = first;

  #stop = first;

  #stopFailure = "";

  #turn: Turn = { runs: false, text: "none" };

  public constructor(context: SessionContext) {
    this.#context = context;
    this.limits = context.limits;
    this.#conversation = new Conversation(context.place.sessionId, context.limits.message);
  }

  public get phase(): SessionPhase {
    return this.#phase;
  }

  // The Session's process, in every phase but noProcess.
  public get process(): Readonly<OpenProcess> | "none" {
    return this.#process;
  }

  public get sessionId(): string {
    return this.#context.place.sessionId;
  }

  // Why the last stop that failed was not confirmed.
  public get stopFailure(): string {
    return this.#stopFailure;
  }

  // Settled for the Host's stop: no process, or one whose end could not be confirmed.
  public get settled(): boolean {
    return this.#phase === "noProcess" || this.#phase === "closeNotConfirmed";
  }

  public appendText(piece: string): void {
    const { text } = this.#turn;

    const grown =
      text === "none"
        ? this.#conversation.add((place) => ({
            ...place,
            complete: false,
            text: piece,
            type: "text",
          }))
        : this.#conversation.append(text, piece);

    this.#turn = { ...this.#turn, text: grown };
  }

  public attach(watcher: Watcher, attachId: string): void {
    this.#conversation.attach(watcher, attachId);
  }

  public beginTurn(prompt: Prompt): void {
    this.#conversation.add((place) => ({ ...place, content: prompt, type: "prompt" }));
    this.#turn = { runs: true, text: "none" };
  }

  public currentStop(): number {
    return this.#stop;
  }

  public detach(watcher: Watcher): void {
    this.#conversation.detach(watcher);
  }

  public endTurn(): void {
    const { text } = this.#turn;

    if (text !== "none") {
      this.#conversation.put({ ...text, complete: true });
    }

    this.#turn = { runs: false, text: "none" };
    this.requests.endTurn();
  }

  public openProcess(): Opened {
    const { background, harness, place, raise } = this.#context;

    const opened = openProcess(harness, place, {
      background,
      ended: (payload): void => {
        raise({ event: "processEnded", payload });
      },
      happened: (happening): void => {
        raise(occurrenceOf(happening));
      },
      interruptFailed: (payload): void => {
        raise({ event: "interruptFailed", payload });
      },
      sessionId: place.sessionId,
      // A report of the end of a turn that could not be read still ends the turn, right after.
      unreadable: ({ endsTurn, ...payload }): void => {
        raise({ event: "unreadable", payload });

        if (endsTurn) {
          raise({ event: "turnEnded", payload: { type: "turnEnded" } });
        }
      },
    });

    // A process whose output cannot be read is held all the same: the Host must still close it.
    if (opened.ok) {
      this.#process = opened.value;
    } else if ("unread" in opened) {
      this.#process = opened.unread;
    }

    return opened;
  }

  public openRequest({ askId, input, toolName }: HappeningOf<"asked">): void {
    this.#requested += 1;

    const item = this.#conversation.add((place): PermissionRequest => ({
      ...place,
      input,
      requestId: `request-${this.#requested}`,
      status: "open",
      toolName,
      type: "permissionRequest",
    }));

    this.requests.open({ askId, item });
  }

  public putRequest(item: PermissionRequest): void {
    this.#conversation.put(item);
  }

  public report(message: string): void {
    this.#context.report(message);
  }

  public showAndReport(words: string): void {
    this.#putFailure(words);
    this.report(words);
  }

  // A failure item; a Harness may give a failure without words, which no Client could read.
  public showFailure(words: string): void {
    const message = words === "" ? "The Harness reported a failure without words." : words;

    this.#putFailure(message);

    if (this.#context.unseen()) {
      this.report(message);
    }
  }

  public startStop(limit: "process" | "turnStop"): number {
    this.#endLimits();
    this.#stop += 1;

    const stop = this.#stop;

    this.#limitTimers.push(
      this.#context.background.after(this.limits[limit], () => {
        this.#context.raise({ event: "limitPassed", payload: { stop } });
      }),
    );

    return stop;
  }

  public stopEnded(outcome: StopOutcome): void {
    this.#endLimits();
    this.#stopFailure = outcome.ok ? "" : outcome.reason;

    for (const reply of this.#waiting.splice(first)) {
      if (outcome.ok) {
        reply.ok({});
      } else {
        reply.fail("stopNotConfirmed", outcome.reason);
      }
    }
  }

  public take(occurrence: SessionOccurrence): void {
    const next = hasProcess(this)
      ? takeSessionEvent(this.#phase, this, occurrence)
      : takeWithoutProcess(this, occurrence);

    if (next !== "stays") {
      this.#phase = next;
    }

    // A Session without a process forgets the one it had: its end has come.
    if (next === "noProcess") {
      this.#process = "none";
    }

    this.#conversation.show(clientStates[this.#phase]);

    if (this.settled) {
      this.#context.settled();
    }
  }

  public turnRuns(): boolean {
    return this.#turn.runs;
  }

  public waitForStop(reply: Reply<"stopTurn">): void {
    reply.hold();
    this.#waiting.push(reply);
  }

  public withdrawAll(): readonly OpenRequest[] {
    const withdrawn = this.requests.closeAll();

    for (const { item } of withdrawn) {
      this.#conversation.put({ ...item, status: "withdrawn" });
    }

    return withdrawn;
  }

  #putFailure(message: string): void {
    this.#conversation.add((place) => ({ ...place, message, type: "failure" }));
  }

  #endLimits(): void {
    for (const cancel of this.#limitTimers.splice(first)) {
      cancel();
    }
  }
}

export { Session };
