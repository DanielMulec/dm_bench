/* What a piece of work came to, kept as a value: its value, or what it threw. A test that must
   go on after a failure, to clean up or to look at more, keeps the failure this way. */

type Outcome<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly error: unknown; readonly ok: false };

const outcomeOf = async <Value>(work: Readonly<Promise<Value>>): Promise<Outcome<Value>> => {
  try {
    const value = await work;

    return { ok: true, value };
  } catch (error) {
    return { error, ok: false };
  }
};

export { outcomeOf };

export type { Outcome };
