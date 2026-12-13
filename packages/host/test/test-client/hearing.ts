import type { Arrival } from "./inbox.ts";

/* How a call of the test Client waits: it listens to what arrives until it has its value, and
   it fails when the test Client breaks on a message that no call owned. */

// What a call makes of one arrival: its value, a wait for more, or a failure of the test.
type Heard<Value> =
  | { readonly heard: "value"; readonly value: Value }
  | { readonly heard: "nothing yet" }
  | { readonly heard: "failure"; readonly description: string };

type Listen = (listener: (arrival: Arrival) => "done" | "more") => void;

const hear = async <Value>(
  listen: Listen,
  interpret: (arrival: Arrival) => Heard<Value>,
): Promise<Value> => {
  const heard = Promise.withResolvers<Value>();

  listen((arrival) => {
    const outcome: Heard<Value> =
      arrival.arrived === "broken"
        ? { description: arrival.description, heard: "failure" }
        : interpret(arrival);

    if (outcome.heard === "nothing yet") {
      return "more";
    }

    if (outcome.heard === "value") {
      heard.resolve(outcome.value);
    } else {
      heard.reject(new Error(outcome.description));
    }

    return "done";
  });

  const value = await heard.promise;

  return value;
};

export { hear };

export type { Heard };
