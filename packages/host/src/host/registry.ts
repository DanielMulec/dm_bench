import type { HostOccurrence } from "./hands.ts";
import type { HostParts } from "./parts.ts";
import type { HostPhase } from "#host/lifecycle/host-phases.ts";
import type { Result } from "@dm-bench/contract";
import { Session } from "#host/sessions/session.ts";

/* The Host's Projects and Sessions, kept in memory until the store comes (ticket 11). */

// What the registry needs to know of the Host it belongs to.
interface RegistryParts {
  readonly host: HostParts;
  readonly phase: () => HostPhase;
  readonly raise: (occurrence: HostOccurrence) => void;
}

// From these phases on no Client can be shown a failure: the connections are closing.
const unseenPhases = new Set<HostPhase>(["closingConnections", "finishingWork", "stopped"]);

class Registry {
  readonly #parts: RegistryParts;

  readonly #projects = new Map<string, string>();

  readonly #sessions = new Map<string, Session>();

  public constructor(parts: RegistryParts) {
    this.#parts = parts;
  }

  public all(): readonly Readonly<Session>[] {
    return [...this.#sessions.values()];
  }

  // Whether every Session is settled for the Host's stop.
  public allSettled(): boolean {
    return this.all().every(({ settled }) => settled);
  }

  public newProject(path: string): string {
    const projectId = `project-${crypto.randomUUID()}`;

    this.#projects.set(projectId, path);

    return projectId;
  }

  public newSession(projectId: string): Result<string, "unknownProject"> {
    const projectPath = this.#projects.get(projectId) ?? "";

    if (projectPath === "") {
      return {
        failure: { code: "unknownProject", message: `There is no Project ${projectId}.` },
        ok: false,
      };
    }

    const sessionId = `session-${crypto.randomUUID()}`;

    this.#sessions.set(sessionId, this.#sessionFor(sessionId, projectPath));

    return { ok: true, value: sessionId };
  }

  public session(sessionId: string): Readonly<Session> | "unknownSession" {
    return this.#sessions.get(sessionId) ?? "unknownSession";
  }

  #sessionFor(sessionId: string, projectPath: string): Session {
    const { host, phase, raise } = this.#parts;

    // What the Session raises reaches the Host with the Session itself, so it needs no lookup.
    const session: Session = new Session({
      background: host.background,
      harness: host.harness,
      limits: host.limits,
      place: { projectPath, sessionId },
      raise: (occurrence): void => {
        raise({ event: "forSession", payload: { occurrence, session } });
      },
      report: (message): void => {
        host.report(`Session ${sessionId}: ${message}`);
      },
      settled: (): void => {
        if (phase() === "closingSessions" && this.allSettled()) {
          raise({ event: "sessionsSettled", payload: { mark: "none" } });
        }
      },
      unseen: (): boolean => unseenPhases.has(phase()),
    });

    return session;
  }
}

export { Registry };
