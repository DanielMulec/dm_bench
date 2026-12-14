import type { HostOptions, RunningHost, StopReport } from "@dm-bench/host";
import type { Attached } from "./steps.ts";
import type { Behaviour } from "#test/stand-ins/stand-in-process.ts";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { attachedClient } from "./steps.ts";
import { hello } from "./views.ts";
import { startHost } from "@dm-bench/host";

/* Starts a Host for one test with small limits, lets the test act on it, and stops it in every
   case. What the Host reported to its failure report comes back with the test's result. */

// Limits small enough that a test does not wait for the real ones.
const testLimits = {
  connections: 200,
  heartbeat: 60_000,
  process: 300,
  turnStop: 300,
  work: 200,
} as const;

interface HostRun<Seen> {
  readonly reported: readonly string[];
  readonly seen: Seen;
  readonly stopped: StopReport;
  // The token of the launch the test ran against.
  readonly token: string;
}

const withHost = async <Seen>(
  options: HostOptions,
  act: (host: RunningHost) => Promise<Seen>,
): Promise<HostRun<Seen>> => {
  const reported: string[] = [];

  const started = await startHost({
    ...options,
    limits: { ...testLimits, ...options.limits },
    reportFailure: (message) => {
      reported.push(message);
    },
  });

  if (!started.ok) {
    throw new Error(started.failure.message);
  }

  try {
    const seen = await act(started.value);
    const stopped = await started.value.stop();

    return { reported, seen, stopped, token: started.value.token };
  } finally {
    await started.value.stop();
  }
};

// A Client attached to a new Session of a Host, the Host, and the stand-in it runs with.
interface InASession extends Attached {
  readonly host: RunningHost;
  readonly standIn: Readonly<StandIn>;
}

interface SessionOptions {
  // How the stand-in's processes answer an interrupt and a close.
  readonly behaviour?: Behaviour;
  readonly limits?: HostOptions["limits"];
}

/* Runs the test's act on a Host whose Harness is a new stand-in, with a Client attached to a new
   Session. */
const withSession = async <Seen>(
  act: (session: InASession) => Promise<Seen>,
  { behaviour, limits = {} }: SessionOptions = {},
): Promise<HostRun<Seen>> => {
  const standIn = new StandIn(behaviour);

  const run = await withHost({ harness: standIn, limits }, async (host: RunningHost) => {
    const attached = await attachedClient(host.url);
    const seen = await act({ ...attached, host, standIn });

    return seen;
  });

  return run;
};

// The same, with a turn begun in the Session.
const withTurn = async <Seen>(
  act: (session: InASession) => Promise<Seen>,
  options: SessionOptions = {},
): Promise<HostRun<Seen>> => {
  const run = await withSession(async (session) => {
    await session.client.request("sendPrompt", { prompt: hello, sessionId: session.sessionId });

    const seen = await act(session);

    return seen;
  }, options);

  return run;
};

export { testLimits, withHost, withSession, withTurn };

export type { HostRun, InASession, SessionOptions };
