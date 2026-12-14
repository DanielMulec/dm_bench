import type { HostEvent, HostPhase } from "./host-phases.ts";
import type { Catalogue } from "./cell.ts";

/* Every cell of the Host's table, by name. The failure report is what `startHost` is given to
   report failures that belong to no Session and to no request; the program writes it to its error
   output. A refusal of an upgrade is an HTTP status with a JSON body of a code and a message, and
   the socket is ended, so that no WebSocket exists. */

const hostCells = {
  afterStop: {
    events: [
      "plainRequest",
      "request",
      "attach",
      "invalidFrame",
      "duplicateId",
      "socketError",
      "connectionClosed",
      "heartbeatTick",
      "pong",
      "serverError",
      "sessionsSettled",
      "connectionsClosed",
      "connectionLimitPassed",
      "workSettled",
      "workLimitPassed",
    ],
    next: ["stays"],
    says: "Cannot happen: after the stop the Host has no socket and no timer. If it comes anyway, nothing changes, and it goes to the failure report.",
  },
  answerStopping: {
    events: ["request", "attach"],
    next: ["stays"],
    says: "Answered with hostStopping if the connection is still open. Nothing changes.",
  },
  answerUpgradeRequired: {
    events: ["plainRequest"],
    next: ["stays"],
    says: "Answered with HTTP 426 and the header Upgrade: websocket: the Host speaks only WebSocket.",
  },
  beginStop: {
    events: ["stopCalled"],
    next: ["closingSessions"],
    says: "Stops listening, so that the system refuses every new connection, and from now on refuses every upgrade and answers every request and attach with hostStopping. Gives every Session hostStops, which closes its process. When every Session is already settled, raises sessionsSettled. stop() returns the promise of a report.",
  },
  closeConnections: {
    events: ["sessionsSettled"],
    next: ["closingConnections"],
    says: 'Stops the heartbeat. Sends close 1001 "The Host is stopping." to every connection and starts the connection limit. No connection can join any more, because upgrades are refused. With no connection open, raises connectionsClosed at once.',
  },
  connectionBroke: {
    events: ["socketError"],
    next: ["stays"],
    says: "The WebSocket library closes the connection itself (1009 for a frame above the size limit) before any of the frame reaches the Host, so nothing in the Host changes. The close follows as its own event. A Client that breaks its connection is no failure of the Host and is not reported.",
  },
  destroyUpgradeAfterStop: {
    events: ["upgrade"],
    next: ["stays"],
    says: "Cannot happen: after the stop the Host no longer listens. If an upgrade comes anyway, its socket is destroyed, nothing else changes, and it goes to the failure report.",
  },
  dropAfterStop: {
    events: ["forSession"],
    next: ["stays"],
    says: "The Host has stopped and acts no more. It can only come from background work that had not settled when the report was made, such as an interrupt that fails late, which the report names. Dropped.",
  },
  dropClosingConnection: {
    events: ["connectionClosed"],
    next: ["stays"],
    says: "The connection leaves the Host's connections and is detached from every Session. When it was the last, the Host raises connectionsClosed.",
  },
  dropConnection: {
    events: ["connectionClosed"],
    next: ["stays"],
    says: "The connection leaves the Host's connections and is detached from every Session it was attached to. Answers it still waited for are dropped. Open permission requests stay.",
  },
  finishStop: {
    events: ["workSettled", "workLimitPassed"],
    next: ["stopped"],
    says: "Ends every timer and gives up reading every output and every connection's frames that have not ended: each is told that it is read no more, nothing more of it is taken, and its end raises no event. stop() resolves with its report, made from what the Sessions are at this moment, so that a process whose end came while the connections closed or the work finished counts as ended: how long the stop took; which of the Sessions that had a process when the stop began (also one whose earlier close was not confirmed) ended, and which were not confirmed ended, with the reason; how many connections closed (when the stop asked them to, or before, while the Host still read the frames they had sent) and how many were cut off (a Client that left earlier in the stop is in neither); and which background work had not settled when the work limit passed.",
  },
  finishWork: {
    events: ["connectionsClosed", "connectionLimitPassed"],
    next: ["finishingWork"],
    says: "Cuts off every connection that has not finished its close and counts it as cut off; one whose socket has closed while the Host still reads the frames that came before its close counts as closed. Destroys every socket that never became a WebSocket, and starts the work limit. The Host now waits for its server's close and for its background work.",
  },
  gateUpgrade: {
    events: ["upgrade"],
    next: ["stays"],
    says: "Checks the Origin, then the token, before the WebSocket library sees the request. An Origin that is present and not allowed: HTTP 403. A missing or wrong token: HTTP 401. Nothing in the Host changes. Otherwise the WebSocket opens with the message limit, joins the Host's connections, and the heartbeat watches it.",
  },
  handleRequest: {
    events: ["request"],
    next: ["stays"],
    says: "addProject records the Project and answers its id. startSession answers unknownProject for an unknown Project, and otherwise starts a Session in the phase noProcess and answers its id. sendPrompt, answerPermission and stopTurn answer unknownSession for an unknown Session, and otherwise go to that Session's table.",
  },
  ignoreLate: {
    events: ["sessionsSettled", "connectionsClosed", "connectionLimitPassed"],
    next: ["stays"],
    says: "It belongs to a step of the stop that is already done: ignored.",
  },
  ignoreTick: {
    events: ["heartbeatTick"],
    next: ["stays"],
    says: "The heartbeat stopped when the connections began to close. A tick still on its way is ignored.",
  },
  markAlive: {
    events: ["pong"],
    next: ["stays"],
    says: "The connection is alive: its count of unanswered pings goes back to zero.",
  },
  notYet: {
    events: [
      "sessionsSettled",
      "connectionsClosed",
      "connectionLimitPassed",
      "workSettled",
      "workLimitPassed",
    ],
    next: ["stays"],
    says: "Cannot happen: this step of the stop has not begun. If it comes anyway, it changes nothing and goes to the failure report.",
  },
  pingOrCut: {
    events: ["heartbeatTick"],
    next: ["stays"],
    says: "A connection that has not answered the last two pings is cut off, and its close follows; its open permission requests stay. Every other connection gets a ping. A tick that comes more than one and a half intervals after the one before does nothing, neither ping nor cut, so that it counts no miss: the Mac slept, or the Host was busy.",
  },
  refuseDuplicateId: {
    events: ["duplicateId"],
    next: ["stays"],
    says: "Answered with invalidMessage in a response without an id, so that the open request still gets its one response with that id. The connection stays open.",
  },
  refuseFrame: {
    events: ["invalidFrame"],
    next: ["stays"],
    says: "Answered with invalidMessage, with the frame's id when one can be read (an id still open on the connection makes it a duplicateId), if the connection is still open. The connection stays open: one bad message ends only itself.",
  },
  refuseUpgradeStopping: {
    events: ["upgrade"],
    next: ["stays"],
    says: "Refused with HTTP 503: the Host is stopping. The socket was accepted before listening ended, and its upgrade came after; this cell is why such a socket can never hold the stop open.",
  },
  reportServerError: {
    events: ["serverError"],
    next: ["stays"],
    says: "Goes to the failure report, and nothing else changes: the connections the Host has, and new connections and requests, are handled as they were before the error.",
  },
  routeAttach: {
    events: ["attach"],
    next: ["stays"],
    says: "Answers unknownSession for an unknown Session. Otherwise the Session's table takes it, and it sends the snapshot.",
  },
  routeSessionEvent: {
    events: ["forSession"],
    next: ["stays"],
    says: "The Session's table takes it.",
  },
  routeSessionEventUnseen: {
    events: ["forSession"],
    next: ["stays"],
    says: "The Session's table takes it. A failure it shows can reach no Client any more, so it also goes to the failure report.",
  },
  sameStop: {
    events: ["stopCalled"],
    next: ["stays"],
    says: "The stop is under way or done: nothing starts again, and the caller gets a promise of the same report.",
  },
} as const satisfies Catalogue<HostEvent, HostPhase>;

type HostCells = typeof hostCells;

export { hostCells };

export type { HostCells };
