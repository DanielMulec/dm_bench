import type { HostActs, HostHands, HostOccurrences } from "./hands.ts";
import type { HostEvent, HostPhase } from "#host/lifecycle/host-phases.ts";
import type { Next } from "#host/lifecycle/cell.ts";
import { connectionActs } from "./acts-of-connections.ts";
import { hostRows } from "#host/lifecycle/host-rows.ts";
import { requestActs } from "./acts-of-requests.ts";
import { stopActs } from "./acts-of-the-stop.ts";

/* How the Host takes an event: the rows of its table name the cell for its phase and the event,
   and the cell's act runs. The compiler demands an act for every cell of the catalogue. */

const hostActs: HostActs = { ...connectionActs, ...requestActs, ...stopActs };

type Dispatch = {
  readonly [Event in HostEvent]: (
    phase: HostPhase,
    host: HostHands,
    occurrence: HostOccurrences[Event],
  ) => Next<HostPhase>;
};

const dispatch: Dispatch = {
  attach: (phase, host, occurrence) => hostActs[hostRows[phase].attach](host, occurrence),
  connectionClosed: (phase, host, occurrence) =>
    hostActs[hostRows[phase].connectionClosed](host, occurrence),
  connectionLimitPassed: (phase, host, occurrence) =>
    hostActs[hostRows[phase].connectionLimitPassed](host, occurrence),
  connectionsClosed: (phase, host, occurrence) =>
    hostActs[hostRows[phase].connectionsClosed](host, occurrence),
  duplicateId: (phase, host, occurrence) => hostActs[hostRows[phase].duplicateId](host, occurrence),
  forSession: (phase, host, occurrence) => hostActs[hostRows[phase].forSession](host, occurrence),
  heartbeatTick: (phase, host, occurrence) =>
    hostActs[hostRows[phase].heartbeatTick](host, occurrence),
  invalidFrame: (phase, host, occurrence) =>
    hostActs[hostRows[phase].invalidFrame](host, occurrence),
  plainRequest: (phase, host, occurrence) =>
    hostActs[hostRows[phase].plainRequest](host, occurrence),
  pong: (phase, host, occurrence) => hostActs[hostRows[phase].pong](host, occurrence),
  request: (phase, host, occurrence) => hostActs[hostRows[phase].request](host, occurrence),
  serverError: (phase, host, occurrence) => hostActs[hostRows[phase].serverError](host, occurrence),
  sessionsSettled: (phase, host, occurrence) =>
    hostActs[hostRows[phase].sessionsSettled](host, occurrence),
  socketError: (phase, host, occurrence) => hostActs[hostRows[phase].socketError](host, occurrence),
  stopCalled: (phase, host, occurrence) => hostActs[hostRows[phase].stopCalled](host, occurrence),
  upgrade: (phase, host, occurrence) => hostActs[hostRows[phase].upgrade](host, occurrence),
  workLimitPassed: (phase, host, occurrence) =>
    hostActs[hostRows[phase].workLimitPassed](host, occurrence),
  workSettled: (phase, host, occurrence) => hostActs[hostRows[phase].workSettled](host, occurrence),
};

// The phase the Host leads to when it takes this event in this phase.
const takeHostEvent = <Event extends HostEvent>(
  phase: HostPhase,
  host: HostHands,
  occurrence: HostOccurrences[Event] & { readonly event: Event },
): Next<HostPhase> => dispatch[occurrence.event](phase, host, occurrence);

export { takeHostEvent };
