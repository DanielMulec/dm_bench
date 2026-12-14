import { Session } from "node:inspector/promises";

// A node of V8's sampled allocation profile: the bytes allocated at one place, and below it.
interface ProfileNode {
  readonly children: readonly ProfileNode[];
  readonly selfSize: number;
}

const bytesBelow = (node: ProfileNode): number =>
  node.children.reduce((sum, child) => sum + bytesBelow(child), node.selfSize);

/* Samples V8's heap every 512 bytes allocated, also for objects the collector has freed again,
   so that the count holds what the code allocated while it ran, not what it kept. */
const sampling = {
  includeObjectsCollectedByMajorGC: true,
  includeObjectsCollectedByMinorGC: true,
  samplingInterval: 512,
};

/* The bytes a piece of code allocates while it runs, from V8's sampling heap profiler. A count of
   work, not a time: load on the machine does not change it, so a test of how work grows with the
   size of its input can hold it. */
const allocatedBytes = async (run: () => void): Promise<number> => {
  const session = new Session();

  session.connect();

  try {
    await session.post("HeapProfiler.startSampling", sampling);
    run();

    const { profile } = await session.post("HeapProfiler.stopSampling");

    return bytesBelow(profile.head);
  } finally {
    session.disconnect();
  }
};

/* The bytes allocated while an asynchronous piece of work runs, for work that goes over a socket:
   everything the process allocates meanwhile counts, the Host's work and the Client's alike. */
const allocatedBytesWhile = async (run: () => Promise<void>): Promise<number> => {
  const session = new Session();

  session.connect();

  try {
    await session.post("HeapProfiler.startSampling", sampling);
    await run();

    const { profile } = await session.post("HeapProfiler.stopSampling");

    return bytesBelow(profile.head);
  } finally {
    session.disconnect();
  }
};

export { allocatedBytes, allocatedBytesWhile };
