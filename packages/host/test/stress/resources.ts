import { setTimeout as sleep } from "node:timers/promises";

/* The sockets, servers and timers of this process, counted by kind: after a stop of the Host
   and the close of every test Client, none may be left that was not there before the run. */

type Counts = Readonly<ReadonlyMap<string, number>>;

const watched = new Set(["TCPServerWrap", "TCPSocketWrap", "Timeout"]);

const none = 0;

const one = 1;

// How often the run looks again while sockets are still closing, in ms.
const lookAgain = 10;

const countResources = (): Counts => {
  const counts = new Map<string, number>();

  for (const kind of process.getActiveResourcesInfo().filter((name) => watched.has(name))) {
    counts.set(kind, (counts.get(kind) ?? none) + one);
  }

  return counts;
};

// The kinds of which there are more now than before, with how many.
const moreThan = (before: Counts, now: Counts): readonly string[] =>
  [...now].flatMap(([kind, count]: readonly [string, number]) => {
    const more = count - (before.get(kind) ?? none);

    return more > none ? [`${more} more ${kind}`] : [];
  });

// What is left over after the run, looked at again until nothing is or the limit has passed.
const leftOver = async (before: Counts, limit: number): Promise<readonly string[]> => {
  const more = moreThan(before, countResources());

  if (more.length === none || limit <= none) {
    return more;
  }

  await sleep(lookAgain);

  const later = await leftOver(before, limit - lookAgain);

  return later;
};

export { countResources, leftOver };

export type { Counts };
