import type { Arrival } from "./inbox.ts";

/* How a call of the test Client waits: it listens to what arrives until it has its value, and
   it fails when the test Client breaks on a message that no call owned. */

// What a call makes of one arrival: its value, a wait for more, or a failure of the test.
type Heard<Value> =
  | { readonly heard: "value"; readonly value: Value }
  | { readonly heard: "nothing yet" }
  | { readonly heard: "failure"; readonly description: string };

type Listen = (listener: (arrival: Arrival) => "done" | "more") => void;

// What a call's own reading of an arrival came to, or what it threw.
type Outcome<Value> = Heard<Value> | { readonly heard: "thrown"; readonly error: unknown };

const outcomeOf = <Value>(
  interpret: (arrival: Arrival) => Heard<Value>,
  arrival: Arrival,
): Outcome<Value> => {
  if (arrival.arrived === "broken") {
    return { description: arrival.description, heard: "failure" };
  }

  // A reading that throws, such as the condition of a wait for a view, fails only its call (E8).
  try {
    return interpret(arrival);
  } catch (error) {
    return { error, heard: "thrown" };
  }
};

/* The call listens first and only then sends what it waits for an answer to, so that a call
   that cannot listen, because the test Client broke, sends nothing (E7). */
const hear = async <Value>(
  listen: Listen,
  interpret: (arrival: Arrival) => Heard<Value>,
  send: () => void,
): Promise<Value> => {
  const heard = Promise.withResolvers<Value>();

  listen((arrival) => {
    const outcome = outcomeOf(interpret, arrival);

    if (outcome.heard === "nothing yet") {
      return "more";
    }

    if (outcome.heard === "value") {
      heard.resolve(outcome.value);
    } else {
      heard.reject(outcome.heard === "thrown" ? outcome.error : new Error(outcome.description));
    }

    return "done";
  });

  send();

  const value = await heard.promise;

  return value;
};

export { hear };

export type { Heard };
