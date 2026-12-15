import type { Decision, Happening, Prompt } from "#host/harness/harness.ts";
import type { FailureCode, MethodName, Value } from "@dm-bench/contract";
import type { OpenProcess, Opened } from "./open-process.ts";
import type { OpenRequest, PermissionRequest, Requests } from "./requests.ts";
import type { HostLimits } from "#host/limits.ts";
import type { SessionCells } from "#host/lifecycle/session-cells.ts";
import type { SessionEvent } from "#host/lifecycle/session-phases.ts";
import type { Watcher } from "./conversation.ts";

/* What reaches a Session with each event, and what the acts of its table may do. An act gets
   the Session's hands and the event, carries out what its cell says, and returns the phase it
   leads to, which its cell must list. */

// The answer to one request of a Client, which the Session gives when it has it.
interface Reply<Method extends MethodName> {
  readonly fail: (code: FailureCode<Method>, message: string) => void;
  // The answer comes later: the request's id stays open on its connection until then.
  readonly hold: () => void;
  readonly ok: (value: Value<Method>) => void;
}

type HappeningOf<Type extends Happening["type"]> = Extract<Happening, { readonly type: Type }>;

interface SessionPayloads {
  readonly answer: {
    readonly decision: Decision;
    readonly reply: Reply<"answerPermission">;
    readonly requestId: string;
  };
  readonly asked: HappeningOf<"asked">;
  readonly attach: { readonly attachId: string; readonly watcher: Watcher };
  readonly detach: { readonly watcher: Watcher };
  readonly hostStops: { readonly stop: "host" };
  readonly interruptFailed: { readonly reason: string; readonly stop: number };
  readonly limitPassed: { readonly stop: number };
  readonly processEnded: { readonly error?: string };
  readonly prompt: { readonly prompt: Prompt; readonly reply: Reply<"sendPrompt"> };
  readonly stopTurn: { readonly reply: Reply<"stopTurn"> };
  readonly textPiece: HappeningOf<"textPiece">;
  readonly turnEnded: HappeningOf<"turnEnded">;
  // What the Harness reported that the Host could not read: the words, and an id it can deny.
  readonly unreadable: { readonly askId?: string; readonly words: string };
  readonly withdrawn: HappeningOf<"withdrawn">;
}

type SessionOccurrences = {
  readonly [Event in SessionEvent]: {
    readonly event: Event;
    readonly payload: SessionPayloads[Event];
  };
};

type SessionOccurrence = SessionOccurrences[SessionEvent];

// How a stop that is waited for ends, for the stopTurns that wait for it.
type StopOutcome = { readonly ok: true } | { readonly ok: false; readonly reason: string };

interface SessionHands {
  readonly appendText: (text: string) => void;
  readonly attach: (watcher: Watcher, attachId: string) => void;
  // Puts the prompt the process took, and begins a turn.
  readonly beginTurn: (prompt: Prompt) => void;
  // The number of the stop under way, or of the last one.
  readonly currentStop: () => number;
  readonly detach: (watcher: Watcher) => void;
  // Puts the turn's text item as complete, if the turn has one, and ends the turn.
  readonly endTurn: () => void;
  readonly limits: HostLimits;
  /* Opens a Harness process for the Session, inside the failure handling; the Session holds it
     also when its output cannot be read. */
  readonly openProcess: () => Opened;
  // Opens a permission request of this turn and puts its item.
  readonly openRequest: (asked: HappeningOf<"asked">) => void;
  // The Session's process, which every phase but noProcess has.
  readonly process: Readonly<OpenProcess> | "none";
  readonly putRequest: (item: PermissionRequest) => void;
  // Reports to the Host's failure report what no Client is shown.
  readonly report: (message: string) => void;
  readonly requests: Readonly<Requests>;
  // Puts a failure item into the conversation.
  readonly showFailure: (message: string) => void;
  // Puts a failure item and gives its words to the Host's failure report as well, once.
  readonly showAndReport: (message: string) => void;
  // Begins a stop: gives it the next number and starts its limit.
  readonly startStop: (limit: "process" | "turnStop") => number;
  // Answers every stopTurn that waits for the stop under way, and ends its limit.
  readonly stopEnded: (outcome: StopOutcome) => void;
  // Whether the turn that ran when the last stop began has not ended.
  readonly turnRuns: () => boolean;
  readonly waitForStop: (reply: Reply<"stopTurn">) => void;
  // Withdraws every open request and gives them, so that an act can deny each to the Harness.
  readonly withdrawAll: () => readonly OpenRequest[];
}

// The hands of a Session that has a process.
interface ProcessHands extends SessionHands {
  readonly process: Readonly<OpenProcess>;
}

/* The cells whose acts call the Session's process. They get the hands of a Session that has
   one, so the compiler refuses one of them in the row of noProcess. */
type ProcessCell =
  | "closeTheProcess"
  | "interruptTheTurn"
  | "openRequest"
  | "openRequestUnlessAsked"
  | "passAnswer"
  | "refuseLateAsk"
  | "refuseUnreadable"
  | "refuseUnreadableWhileWaiting"
  | "sendIntoProcess";

type HandsOf<Name extends keyof SessionCells> = Name extends ProcessCell
  ? ProcessHands
  : SessionHands;

type EventsOf<Name extends keyof SessionCells> = SessionCells[Name]["events"][number];

type SessionAct<Name extends keyof SessionCells> = (
  session: HandsOf<Name>,
  occurrence: SessionOccurrences[EventsOf<Name>],
) => SessionCells[Name]["next"][number];

type SessionActs = { readonly [Name in keyof SessionCells]: SessionAct<Name> };

export type {
  HappeningOf,
  ProcessHands,
  Reply,
  SessionActs,
  SessionHands,
  SessionOccurrence,
  SessionOccurrences,
  SessionPayloads,
  StopOutcome,
};
