import type { HostOccurrence, Link } from "./hands.ts";
import type { HostParts, StopReport } from "./parts.ts";
import type { Cancel } from "#host/background/background.ts";
import type { HostServer } from "#host/connections/server.ts";
import type { Session } from "#host/sessions/session.ts";
import { pending } from "#host/background/background.ts";

/* The Host's stop, step by step as its table names them: the Sessions close their processes,
   then the connections close, then the background work settles; each step within its limit.
   What it counts becomes the report that stop() resolves with. */

interface StoppingParts {
  readonly host: HostParts;
  readonly raise: (occurrence: HostOccurrence) => void;
  readonly server: Readonly<HostServer>;
}

const none = 0;

const mark = { mark: "none" } as const;

class Stopping {
  readonly #gone = pending<"gone">();

  readonly #limitTimers: Cancel[] = [];

  readonly #parts: StoppingParts;

  readonly #stopped = pending<StopReport>();

  /* The Sessions that had a process when the stop began, also one whose earlier close was not
     confirmed: the stop closes it again, and the report names it. */
  readonly #stoppedSessions = new Set<string>();

  #began = none;

  #closed = none;

  #cutOff = none;

  #cutting = false;

  public constructor(parts: StoppingParts) {
    this.#parts = parts;
  }

  // The report that the stop ends with.
  public get report(): Readonly<Promise<StopReport>> {
    return this.#stopped.promise;
  }

  // Stops listening, and closes every Session's process.
  public begin(sessions: readonly Readonly<Session>[]): void {
    this.#began = performance.now();
    this.#parts.server.close();

    for (const session of sessions) {
      if (session.phase !== "noProcess") {
        this.#stoppedSessions.add(session.sessionId);
      }

      session.take({ event: "hostStops", payload: { stop: "host" } });
    }

    if (sessions.every(({ settled }) => settled)) {
      this.#parts.raise({ event: "sessionsSettled", payload: mark });
    }
  }

  public closeConnections(connections: readonly Link[]): void {
    for (const connection of connections) {
      connection.close();
    }

    this.#limitTimers.push(
      this.#parts.host.background.after(this.#parts.host.limits.connections, () => {
        this.#parts.raise({ event: "connectionLimitPassed", payload: mark });
      }),
    );

    if (connections.length === none) {
      this.#parts.raise({ event: "connectionsClosed", payload: mark });
    }
  }

  // A connection has left the Host; once the rest is cut off, the last one ends the wait for them.
  public connectionLeft(left: number): void {
    if (this.#cutting && left === none) {
      this.#gone.settle("gone");
    }
  }

  /* Counts a connection that closed after the stop asked it to (closingConnections), and says
     whether it was the last. One that closes once cut off ends the wait for it, uncounted. */
  public countClosed(left: number): boolean {
    this.#closed += 1;

    return left === none;
  }

  // Cuts off every connection left, destroys every socket left, and waits for the background work.
  public cutOffTheRest(connections: readonly Link[]): void {
    for (const cancel of this.#limitTimers.splice(none)) {
      cancel();
    }

    this.#cutting = true;
    this.#countTheRest(connections);

    for (const connection of connections) {
      connection.cutOff();
    }

    this.#parts.server.destroySockets();
    this.connectionLeft(connections.length);
    this.#parts.host.background.run({
      name: "the close of the connections left at the stop",
      settled: () => {
        // The Host settles this wait itself, when the last connection has gone: it cannot fail.
      },
      work: this.#gone.promise,
    });
    this.#settleWork();
  }

  // Resolves stop() with the report, made from what the Sessions are now.
  public finish(sessions: readonly Readonly<Session>[], unsettled: readonly string[]): void {
    this.#parts.host.background.end();

    const stopped = sessions.filter(({ sessionId }) => this.#stoppedSessions.has(sessionId));

    this.#stopped.settle({
      connections: { closed: this.#closed, cutOff: this.#cutOff },
      sessions: {
        ended: stopped.flatMap(({ phase, sessionId }) =>
          phase === "noProcess" ? [sessionId] : [],
        ),
        notConfirmed: stopped.flatMap(({ phase, sessionId, stopFailure }) =>
          phase === "noProcess" ? [] : [{ reason: stopFailure, sessionId }],
        ),
      },
      took: performance.now() - this.#began,
      unsettled,
    });
  }

  /* A connection whose socket closed when asked counts as closed, also while the Host still reads
     the frames that came before its close; the others are cut off. */
  #countTheRest(connections: readonly Link[]): void {
    const closed = connections.filter(({ socketClosed }) => socketClosed).length;

    this.#closed += closed;
    this.#cutOff += connections.length - closed;
  }

  #settleWork(): void {
    const { background, limits } = this.#parts.host;

    background.settle(limits.work, (unsettled) => {
      this.#parts.raise(
        unsettled.length === none
          ? { event: "workSettled", payload: { unsettled } }
          : { event: "workLimitPassed", payload: { unsettled } },
      );
    });
  }
}

export { Stopping };
