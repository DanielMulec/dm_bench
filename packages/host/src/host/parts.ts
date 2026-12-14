import type { Background } from "#host/background/background.ts";
import type { Harness } from "#host/harness/harness.ts";
import type { HostLimits } from "#host/limits.ts";
import type { Line } from "#host/line.ts";

// What a Host is built from when it starts.
interface HostParts {
  readonly allowedOrigins: readonly string[];
  readonly background: Readonly<Background>;
  readonly harness: Harness;
  readonly limits: HostLimits;
  readonly line: Readonly<Line>;
  readonly report: (message: string) => void;
  readonly token: string;
}

// What a stop of the Host ended with.
interface StopReport {
  readonly connections: { readonly closed: number; readonly cutOff: number };
  readonly sessions: {
    readonly ended: readonly string[];
    readonly notConfirmed: readonly { readonly reason: string; readonly sessionId: string }[];
  };
  // How long the stop took, in milliseconds.
  readonly took: number;
  // The background work that had not settled when the work limit passed.
  readonly unsettled: readonly string[];
}

export type { HostParts, StopReport };
