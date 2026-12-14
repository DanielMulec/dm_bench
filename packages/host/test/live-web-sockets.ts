import { WebSocket } from "ws";
import { queryObjects } from "node:v8";
import { setTimeout as sleep } from "node:timers/promises";

/* How many WebSockets of the `ws` library this process still holds: the Host's side of each
   connection, and a raw Client's. V8 counts them after a full collection of garbage, so a
   WebSocket that nothing holds any more is not counted. A count of what is kept, not a time. */
const liveWebSockets = (): number => queryObjects(WebSocket, { format: "count" });

// How long to wait between two counts.
const aMoment = 20;

// The count once it is `expected`, or the count once the time `until` (of performance.now()) has passed.
const countedUntil = async (expected: number, until: number): Promise<number> => {
  const count = liveWebSockets();

  if (count === expected || performance.now() > until) {
    return count;
  }

  await sleep(aMoment);

  const later = await countedUntil(expected, until);

  return later;
};

/* The count once it is `expected`, or the count when `limit` milliseconds have passed: the Host
   may still be reading what a connection sent before it went. */
const liveWebSocketsOnceAt = async (expected: number, limit: number): Promise<number> => {
  const count = await countedUntil(expected, performance.now() + limit);

  return count;
};

export { liveWebSockets, liveWebSocketsOnceAt };
