import type { ClientMessage, MethodName, Refusal, Result } from "@dm-bench/contract";
import type { PlainRequest, Upgrade } from "#host/connections/server.ts";
import type { Reply, SessionOccurrence } from "#host/sessions/hands.ts";
import type { Connection } from "#host/connections/connection.ts";
import type { Door } from "#host/connections/gate.ts";
import type { HostCells } from "#host/lifecycle/host-cells.ts";
import type { HostEvent } from "#host/lifecycle/host-phases.ts";
import type { Session } from "#host/sessions/session.ts";

/* What reaches the Host with each event, and what the acts of its table may do. An act gets the
   Host's hands and the event, carries out what its cell says, and returns the phase it leads to,
   which its cell must list. */

type Link = Readonly<Connection>;

type RequestMessage = Extract<ClientMessage, { readonly kind: "request" }>;

type AttachMessage = Extract<ClientMessage, { readonly kind: "attach" }>;

// The payload of an event that brings nothing but itself.
interface Mark {
  readonly mark: "none";
}

interface HostPayloads {
  readonly attach: { readonly connection: Link; readonly message: AttachMessage };
  readonly connectionClosed: { readonly connection: Link };
  readonly connectionLimitPassed: Mark;
  readonly connectionsClosed: Mark;
  readonly duplicateId: { readonly connection: Link; readonly id: string };
  readonly forSession: {
    readonly occurrence: SessionOccurrence;
    readonly session: Readonly<Session>;
  };
  readonly heartbeatTick: { readonly late: boolean };
  readonly invalidFrame: { readonly connection: Link; readonly refusal: Refusal };
  readonly plainRequest: PlainRequest;
  readonly pong: { readonly connection: Link };
  readonly request: { readonly connection: Link; readonly message: RequestMessage };
  readonly serverError: { readonly reason: string };
  readonly sessionsSettled: Mark;
  readonly socketError: { readonly connection: Link };
  readonly stopCalled: Mark;
  readonly upgrade: Upgrade;
  readonly workLimitPassed: { readonly unsettled: readonly string[] };
  readonly workSettled: { readonly unsettled: readonly string[] };
}

type HostOccurrences = {
  readonly [Event in HostEvent]: { readonly event: Event; readonly payload: HostPayloads[Event] };
};

type HostOccurrence = HostOccurrences[HostEvent];

interface HostHands {
  // Opens the WebSocket of an upgrade that the gate let in, and makes it a connection.
  readonly adopt: (upgrade: Upgrade) => void;
  // Stops listening, gives every Session hostStops, and starts the wait for the server's close.
  readonly beginStop: () => void;
  // Starts closing every connection with 1001 and starts the connection limit.
  readonly closeConnections: () => void;
  readonly connections: () => readonly Link[];
  // Counts a connection that closed during the stop; true when it was the last.
  readonly countClosed: () => boolean;
  // Cuts off every connection left, destroys every socket left, and waits for the work.
  readonly cutOffTheRest: () => void;
  // Takes a connection out of the Host's connections and detaches it from its Sessions.
  readonly drop: (connection: Link) => void;
  // Resolves stop() with its report.
  readonly finish: (unsettled: readonly string[]) => void;
  // Who may open a WebSocket to the Host: the allowed Origins and the launch's token.
  readonly door: Door;
  readonly newProject: (path: string) => string;
  readonly newSession: (projectId: string) => Result<string, "unknownProject">;
  readonly raise: (occurrence: HostOccurrence) => void;
  readonly reply: <Method extends MethodName>(connection: Link, id: string) => Reply<Method>;
  readonly report: (message: string) => void;
  readonly session: (sessionId: string) => Readonly<Session> | "unknownSession";
}

type EventsOf<Name extends keyof HostCells> = HostCells[Name]["events"][number];

type HostAct<Name extends keyof HostCells> = (
  host: HostHands,
  occurrence: HostOccurrences[EventsOf<Name>],
) => HostCells[Name]["next"][number];

type HostActs = { readonly [Name in keyof HostCells]: HostAct<Name> };

export type { HostActs, HostHands, HostOccurrence, HostOccurrences, Link, RequestMessage };
