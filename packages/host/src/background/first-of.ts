/* The first of several waits to settle, for a caller that goes on at whichever comes first: the
   program stops at a signal or at the end of its input, whichever comes first. Combining
   promises is work that takes time, so it lives here, in the one place that starts such work
   (CODING_STANDARDS.md, "One place starts background work"). */
const firstOf = async <Value>(waits: readonly Readonly<Promise<Value>>[]): Promise<Value> => {
  const first = await Promise.race(waits);

  return first;
};

export { firstOf };
