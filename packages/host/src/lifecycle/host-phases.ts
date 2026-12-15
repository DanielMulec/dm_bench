import type { EventEntry, PhaseEntry } from "./cell.ts";

/* The phases of the Host, split the way its stop waits, and the events that concern the Host as
   a whole. An event for one Session goes on to that Session's table. */

const hostPhases = [
  {
    means: "The Host listens on 127.0.0.1 and serves its Clients. stop() has not been called.",
    phase: "serving",
  },
  {
    means:
      "The stop has begun. The Host no longer listens; every upgrade is refused and every request and attach is answered with hostStopping. Each Session closes its process. The Host waits until every Session's process is confirmed ended, or its close failed at once or passed the process limit (8 s by default).",
    phase: "closingSessions",
  },
  {
    means:
      'Every Session is settled. The Host has sent close 1001 "The Host is stopping." to every connection and waits until each has closed, at most for the connection limit (1 s by default).',
    phase: "closingConnections",
  },
  {
    means:
      "Every connection has closed or has been cut off. The heartbeat has stopped. The Host waits until its server has closed, the close of every connection left at the stop has come (one cut off, and one whose socket had closed while the Host still read its frames), and its background work has settled, at most for the work limit (1 s by default).",
    phase: "finishingWork",
  },
  {
    means:
      "stop() has resolved with its report. The Host has no socket and no timer left, reads no output any more, and acts on nothing more.",
    phase: "stopped",
  },
] as const satisfies readonly PhaseEntry<string>[];

const hostEvents = [
  { event: "upgrade", label: "A connection asks to become a WebSocket (the HTTP upgrade)" },
  { event: "plainRequest", label: "A plain HTTP request arrives" },
  { event: "request", label: "A valid request arrives on a connection" },
  { event: "attach", label: "A valid attach arrives on a connection" },
  { event: "invalidFrame", label: "A frame arrives that is not a valid message" },
  {
    event: "duplicateId",
    label: "A frame, valid or not, carries an id still open on its connection",
  },
  {
    event: "socketError",
    label: "A connection breaks: a frame above the size limit, broken framing, or a reset",
  },
  {
    event: "connectionClosed",
    label: "A connection closes; it comes after every frame the connection sent before its close",
  },
  { event: "heartbeatTick", label: "The heartbeat's interval passes" },
  { event: "pong", label: "A connection answers a ping" },
  { event: "forSession", label: "An event for one Session: from its Harness, or its limit" },
  { event: "serverError", label: "The listening server reports an error" },
  { event: "stopCalled", label: "stop() is called" },
  { event: "sessionsSettled", label: "Every Session is settled for the stop" },
  { event: "connectionsClosed", label: "The last connection has closed" },
  { event: "connectionLimitPassed", label: "The connection limit passes" },
  { event: "workSettled", label: "The server has closed and no background work is left" },
  { event: "workLimitPassed", label: "The work limit passes" },
] as const satisfies readonly EventEntry<string>[];

type HostPhase = (typeof hostPhases)[number]["phase"];

type HostEvent = (typeof hostEvents)[number]["event"];

export { hostEvents, hostPhases };

export type { HostEvent, HostPhase };
