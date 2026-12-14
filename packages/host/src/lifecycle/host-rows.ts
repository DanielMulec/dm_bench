import type { HostEvent, HostPhase } from "./host-phases.ts";
import type { HostCells } from "./host-cells.ts";
import type { Rows } from "./cell.ts";

/* The table of the Host: for every phase, for every event, the cell of the catalogue that
   applies. The Host takes every event through this table; an event for one Session goes on to
   that Session's table. Cells that several phases share are named once below. */

// While the Host has connections: what a frame or a socket brings is answered the same way.
const withConnections = {
  duplicateId: "refuseDuplicateId",
  invalidFrame: "refuseFrame",
  plainRequest: "answerUpgradeRequired",
  pong: "markAlive",
  serverError: "reportServerError",
  socketError: "connectionBroke",
} as const;

// From the first step of the stop on: nothing new is let in or taken on.
const whileStopping = {
  ...withConnections,
  attach: "answerStopping",
  request: "answerStopping",
  stopCalled: "sameStop",
  upgrade: "refuseUpgradeStopping",
} as const;

const hostRows: Rows<HostCells, HostPhase, HostEvent> = {
  closingConnections: {
    ...whileStopping,
    connectionClosed: "dropClosingConnection",
    connectionLimitPassed: "finishWork",
    connectionsClosed: "finishWork",
    forSession: "routeSessionEventUnseen",
    heartbeatTick: "ignoreTick",
    sessionsSettled: "ignoreLate",
    workLimitPassed: "notYet",
    workSettled: "notYet",
  },
  closingSessions: {
    ...whileStopping,
    connectionClosed: "dropConnection",
    connectionLimitPassed: "notYet",
    connectionsClosed: "notYet",
    forSession: "routeSessionEvent",
    heartbeatTick: "pingOrCut",
    sessionsSettled: "closeConnections",
    workLimitPassed: "notYet",
    workSettled: "notYet",
  },
  finishingWork: {
    ...whileStopping,
    connectionClosed: "dropConnection",
    connectionLimitPassed: "ignoreLate",
    connectionsClosed: "ignoreLate",
    forSession: "routeSessionEventUnseen",
    heartbeatTick: "ignoreTick",
    sessionsSettled: "ignoreLate",
    workLimitPassed: "finishStop",
    workSettled: "finishStop",
  },
  serving: {
    ...withConnections,
    attach: "routeAttach",
    connectionClosed: "dropConnection",
    connectionLimitPassed: "notYet",
    connectionsClosed: "notYet",
    forSession: "routeSessionEvent",
    heartbeatTick: "pingOrCut",
    request: "handleRequest",
    sessionsSettled: "notYet",
    stopCalled: "beginStop",
    upgrade: "gateUpgrade",
    workLimitPassed: "notYet",
    workSettled: "notYet",
  },
  stopped: {
    attach: "afterStop",
    connectionClosed: "afterStop",
    connectionLimitPassed: "afterStop",
    connectionsClosed: "afterStop",
    duplicateId: "afterStop",
    forSession: "dropAfterStop",
    heartbeatTick: "afterStop",
    invalidFrame: "afterStop",
    plainRequest: "afterStop",
    pong: "afterStop",
    request: "afterStop",
    serverError: "afterStop",
    sessionsSettled: "afterStop",
    socketError: "afterStop",
    stopCalled: "sameStop",
    upgrade: "destroyUpgradeAfterStop",
    workLimitPassed: "afterStop",
    workSettled: "afterStop",
  },
};

export { hostRows };
