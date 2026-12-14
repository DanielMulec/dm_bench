import type { ProcessHands, SessionActs, SessionHands, SessionOccurrences } from "./hands.ts";
import type { SessionEvent, SessionPhase } from "#host/lifecycle/session-phases.ts";
import type { Next } from "#host/lifecycle/cell.ts";
import { clientActs } from "./acts-of-clients.ts";
import { harnessActs } from "./acts-of-the-harness.ts";
import { sessionRows } from "#host/lifecycle/session-rows.ts";
import { stopActs } from "./acts-of-stops.ts";

/* How a Session takes an event: the rows of its table name the cell for its phase and the event,
   and the cell's act runs. The compiler demands an act for every cell of the catalogue. */

const sessionActs: SessionActs = { ...clientActs, ...harnessActs, ...stopActs };

type Dispatch = {
  readonly [Event in SessionEvent]: (
    phase: SessionPhase,
    session: ProcessHands,
    occurrence: SessionOccurrences[Event],
  ) => Next<SessionPhase>;
};

const dispatch: Dispatch = {
  answer: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].answer](session, occurrence),
  asked: (phase, session, occurrence) => sessionActs[sessionRows[phase].asked](session, occurrence),
  attach: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].attach](session, occurrence),
  detach: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].detach](session, occurrence),
  hostStops: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].hostStops](session, occurrence),
  interruptFailed: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].interruptFailed](session, occurrence),
  limitPassed: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].limitPassed](session, occurrence),
  processEnded: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].processEnded](session, occurrence),
  prompt: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].prompt](session, occurrence),
  stopTurn: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].stopTurn](session, occurrence),
  textPiece: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].textPiece](session, occurrence),
  turnEnded: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].turnEnded](session, occurrence),
  unreadable: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].unreadable](session, occurrence),
  withdrawn: (phase, session, occurrence) =>
    sessionActs[sessionRows[phase].withdrawn](session, occurrence),
};

// The row of a Session without a process: none of its cells needs one.
const { noProcess } = sessionRows;

type DispatchWithoutProcess = {
  readonly [Event in SessionEvent]: (
    session: SessionHands,
    occurrence: SessionOccurrences[Event],
  ) => Next<SessionPhase>;
};

const dispatchWithoutProcess: DispatchWithoutProcess = {
  answer: (session, occurrence) => sessionActs[noProcess.answer](session, occurrence),
  asked: (session, occurrence) => sessionActs[noProcess.asked](session, occurrence),
  attach: (session, occurrence) => sessionActs[noProcess.attach](session, occurrence),
  detach: (session, occurrence) => sessionActs[noProcess.detach](session, occurrence),
  hostStops: (session, occurrence) => sessionActs[noProcess.hostStops](session, occurrence),
  interruptFailed: (session, occurrence) =>
    sessionActs[noProcess.interruptFailed](session, occurrence),
  limitPassed: (session, occurrence) => sessionActs[noProcess.limitPassed](session, occurrence),
  processEnded: (session, occurrence) => sessionActs[noProcess.processEnded](session, occurrence),
  prompt: (session, occurrence) => sessionActs[noProcess.prompt](session, occurrence),
  stopTurn: (session, occurrence) => sessionActs[noProcess.stopTurn](session, occurrence),
  textPiece: (session, occurrence) => sessionActs[noProcess.textPiece](session, occurrence),
  turnEnded: (session, occurrence) => sessionActs[noProcess.turnEnded](session, occurrence),
  unreadable: (session, occurrence) => sessionActs[noProcess.unreadable](session, occurrence),
  withdrawn: (session, occurrence) => sessionActs[noProcess.withdrawn](session, occurrence),
};

// The phase a Session with a process leads to when it takes this event in this phase.
const takeSessionEvent = <Event extends SessionEvent>(
  phase: SessionPhase,
  session: ProcessHands,
  occurrence: SessionOccurrences[Event] & { readonly event: Event },
): Next<SessionPhase> => dispatch[occurrence.event](phase, session, occurrence);

// The phase a Session without a process leads to when it takes this event.
const takeWithoutProcess = <Event extends SessionEvent>(
  session: SessionHands,
  occurrence: SessionOccurrences[Event] & { readonly event: Event },
): Next<SessionPhase> => dispatchWithoutProcess[occurrence.event](session, occurrence);

export { takeSessionEvent, takeWithoutProcess };
