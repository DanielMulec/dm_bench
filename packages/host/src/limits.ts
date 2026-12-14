import { MessageLimit } from "@dm-bench/contract";

/* How long the Host waits for each step of a stop, how often it checks that a connection is
   alive, and the largest message. These are first values; the stop ticket (#42) and the quit
   ticket (#53) check the stops against the real Claude Code. A test passes small ones. */

interface Limits {
  // The largest connection's close the Host waits for before it cuts the rest off, in ms.
  readonly connections: number;
  // How often the Host pings each connection, in ms. Two pings in a row without an answer cut it off.
  readonly heartbeat: number;
  // The largest message in either direction, in bytes of UTF-8.
  readonly message: number;
  // How long the Host waits for a Harness process to be confirmed ended after a close, in ms.
  readonly process: number;
  // How long the Host waits for an interrupted turn to end, in ms.
  readonly turnStop: number;
  // How long the Host's stop waits for its background work after the connections, in ms.
  readonly work: number;
}

// The limits a Host runs with: the message limit checked by the contract, so that it can cut to it.
interface HostLimits extends Omit<Limits, "message"> {
  readonly message: MessageLimit;
}

/* The SDK's own close ends the input, sends SIGTERM after 2 s and SIGKILL after 7 s, so the
   process limit lets that run to its end. T3 Code waits 10 s for an interrupt. */
const defaultLimits: Limits = {
  connections: 1000,
  heartbeat: 15_000,
  message: 1_048_576,
  process: 8000,
  turnStop: 10_000,
  work: 1000,
};

/* The limits a Host runs with: the defaults, with those given instead. A message limit the
   contract cannot cut to, below its smallest or no number at all, gives the smallest. */
const limitsOf = (given: Partial<Limits> = {}): HostLimits => {
  const merged = { ...defaultLimits, ...given };
  const message = MessageLimit.read(merged.message);

  return { ...merged, message: message.ok ? message.value : MessageLimit.smallest };
};

export { limitsOf };

export type { HostLimits, Limits };
