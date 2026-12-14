import { Background } from "./background/background.ts";
import type { Harness } from "./harness/harness.ts";
import { Host } from "./host/host.ts";
import type { Limits } from "./limits.ts";
import { Line } from "./line.ts";
import type { Result } from "@dm-bench/contract";
import type { StopReport } from "./host/parts.ts";
import { addressOf } from "./connections/server.ts";
import { limitsOf } from "./limits.ts";
import { randomBytes } from "node:crypto";

/* Starts a Host: one WebSocket on 127.0.0.1, on a port the system picks, protected by a token
   that is new at every start. This is one of the edges where the Host awaits: here the caller
   waits for the server to listen, and for the stop's report. */

interface HostOptions {
  // The Origins from which a page in a browser may connect. A connection without one needs only the token.
  readonly allowedOrigins?: readonly string[];
  readonly harness: Harness;
  readonly limits?: Partial<Limits>;
  // Takes what fails and belongs to no Session and no request, and what no Client can be shown.
  readonly reportFailure?: (message: string) => void;
}

interface RunningHost {
  readonly port: number;
  // Stops the Host: refuses new connections, closes what exists, within its limits.
  readonly stop: () => Promise<StopReport>;
  readonly token: string;
  // The address a Client connects to, with the token in it.
  readonly url: string;
}

const tokenBytes = 32;

const withoutReport = (): void => {
  // A Host started without a failure report drops what it would report.
};

/* The caller's failure report, kept from failing the Host: the line and the background work
   report through it from inside their own failure handling, where a second throw would stop
   them. A report that fails has nowhere left to say so. */
const guarded =
  (report: (message: string) => void) =>
  (message: string): void => {
    try {
      report(message);
    } catch {
      // The report itself failed; nothing is left to tell.
    }
  };

const startHost = async (options: HostOptions): Promise<Result<RunningHost, "cannotListen">> => {
  const report = guarded(options.reportFailure ?? withoutReport);
  const token = randomBytes(tokenBytes).toString("base64url");

  const host = new Host({
    allowedOrigins: options.allowedOrigins ?? [],
    background: new Background(report),
    harness: options.harness,
    limits: limitsOf(options.limits),
    line: new Line(report),
    report,
    token,
  });

  const listening = await host.listening;

  // The system refused to listen: the Host has nothing to serve.
  if (!listening.ok) {
    return listening;
  }

  host.startHeartbeat();

  const port = listening.value;

  const stop = async (): Promise<StopReport> => {
    host.stop();

    const stopped = await host.stopped;

    return stopped;
  };

  return { ok: true, value: { port, stop, token, url: addressOf(port, token) } };
};

export { startHost };

export type { HostOptions, RunningHost };
