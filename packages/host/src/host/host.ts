import type { HostHands, HostOccurrence, Link } from "./hands.ts";
import type { HostParts, StopReport } from "./parts.ts";
import type { HostServer as Server, Upgrade } from "#host/connections/server.ts";
import { frameOccurrence, replyOn } from "./talk.ts";
import { Connection } from "#host/connections/connection.ts";
import type { ConnectionEvents } from "#host/connections/connection.ts";
import type { HostPhase } from "#host/lifecycle/host-phases.ts";
import { HostServer } from "#host/connections/server.ts";
import { Registry } from "./registry.ts";
import { Stopping } from "./stopping.ts";
import { takeHostEvent } from "./dispatch.ts";

/* The Host: its server and connections, its Projects and Sessions, and its phase in the
   lifecycle table. It takes every event through its table, one step at a time through the line;
   the acts of the table change it through the hands below. */

const noHeartbeat = (): void => {
  // Before the server listens there is no heartbeat to end.
};

class Host implements HostHands {
  // The port the Host listens on, or the reason it could not listen.
  public readonly listening: Server["listening"];

  // Who may open a WebSocket to the Host.
  public readonly door: HostHands["door"];

  public readonly reply = replyOn;

  readonly #connections = new Set<Link>();

  readonly #parts: HostParts;

  readonly #registry: Registry;

  readonly #server: HostServer;

  readonly #stopping: Stopping;

  // Ends the heartbeat; nothing to end until the heartbeat has started.
  #heartbeat: () => void = noHeartbeat;

  #phase: HostPhase = "serving";

  public constructor(parts: HostParts) {
    const raise = (occurrence: HostOccurrence): void => {
      this.raise(occurrence);
    };

    this.#parts = parts;
    this.door = { allowedOrigins: parts.allowedOrigins, token: parts.token };
    this.#registry = new Registry({ host: parts, phase: (): HostPhase => this.#phase, raise });
    this.#server = new HostServer({
      background: parts.background,
      events: {
        failed: (reason): void => {
          raise({ event: "serverError", payload: { reason } });
        },
        plainRequest: (request): void => {
          raise({ event: "plainRequest", payload: request });
        },
        upgrade: (upgrade): void => {
          raise({ event: "upgrade", payload: upgrade });
        },
      },
      messageLimit: parts.limits.message.bytes,
    });
    this.#stopping = new Stopping({ host: parts, raise, server: this.#server });
    this.listening = this.#server.listening;
  }

  // The report the Host's stop ends with.
  public get stopped(): Readonly<Promise<StopReport>> {
    return this.#stopping.report;
  }

  public adopt(upgrade: Upgrade): void {
    upgrade.adopt((webSocket) => {
      const connection = new Connection(
        webSocket,
        this.#connectionEvents(),
        this.#parts.background,
      );

      // The WebSocket library calls back at once; a call after the stop began is cut off.
      if (this.#phase === "serving") {
        this.#connections.add(connection);
      } else {
        connection.cutOff();
      }
    });
  }

  public beginStop(): void {
    this.#stopping.begin(this.#registry.all());
  }

  public closeConnections(): void {
    this.#heartbeat();
    this.#stopping.closeConnections(this.connections());
  }

  public connections(): readonly Link[] {
    return [...this.#connections];
  }

  public countClosed(): boolean {
    return this.#stopping.countClosed(this.#connections.size);
  }

  public cutOffTheRest(): void {
    this.#stopping.cutOffTheRest(this.connections());
  }

  public drop(connection: Link): void {
    this.#connections.delete(connection);

    for (const detach of connection.attachments()) {
      detach();
    }

    this.#stopping.connectionLeft(this.#connections.size);
  }

  public finish(unsettled: readonly string[]): void {
    this.#stopping.finish(this.#registry.all(), unsettled);
  }

  public newProject(path: string): string {
    return this.#registry.newProject(path);
  }

  public newSession(projectId: string): ReturnType<HostHands["newSession"]> {
    return this.#registry.newSession(projectId);
  }

  public raise(occurrence: HostOccurrence): void {
    this.#parts.line.take(() => {
      this.#take(occurrence);
    });
  }

  public report(message: string): void {
    this.#parts.report(message);
  }

  /* Starts the heartbeat, once the server listens: a timer keeps the process alive, so a Host
     that could not listen starts none, and a program whose Host could not listen ends by itself. */
  public startHeartbeat(): void {
    this.#heartbeat = this.#parts.background.repeat(this.#parts.limits.heartbeat, (late): void => {
      this.raise({ event: "heartbeatTick", payload: { late } });
    });
  }

  public session(sessionId: string): ReturnType<HostHands["session"]> {
    return this.#registry.session(sessionId);
  }

  // Begins the Host's stop; `stopped` gives its report.
  public stop(): void {
    this.raise({ event: "stopCalled", payload: { mark: "none" } });
  }

  #connectionEvents(): ConnectionEvents {
    return {
      broke: (connection): void => {
        this.raise({ event: "socketError", payload: { connection } });
      },
      closed: (connection): void => {
        this.raise({ event: "connectionClosed", payload: { connection } });
      },
      frame: (connection, frame): void => {
        this.raise(frameOccurrence(connection, frame));
      },
      pong: (connection): void => {
        this.raise({ event: "pong", payload: { connection } });
      },
    };
  }

  #take(occurrence: HostOccurrence): void {
    const next = takeHostEvent(this.#phase, this, occurrence);

    if (next !== "stays") {
      this.#phase = next;
    }
  }
}

export { Host };
