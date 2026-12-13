import type { Arrival, OwnerlessRefusal } from "./inbox.ts";
import type { FailureCode, MethodName, Params, Response, Result, Value } from "@dm-bench/contract";
import { createInbox, noOwner } from "./inbox.ts";
import { on, once } from "node:events";
import { readClientMessage, readResponseValue, writeMessage } from "@dm-bench/contract";
import { z } from "zod";

/* The Client that every test of the Host acts through. It speaks the contract over a real
   WebSocket, with the WebSocket that Node and the browser both have built in, and checks every
   message from the Host with the Client's reader from the contract.

   A refused message that belongs to one call ends only that call. A refused message that belongs
   to no call fails every call that waits and every call after it, and `close` fails while the
   test has not taken it with `takeRefusals`. Before it closes, `close` waits until every frame
   the Host sent has arrived, so that a test cannot end before an invalid message is seen. */

// A Client-side failure that never travels: the connection closed before the answer came.
type ClientFailureCode = "connectionClosed";

type RequestResult<Method extends MethodName> = Result<
  Value<Method>,
  ClientFailureCode | FailureCode<Method>
>;

interface TestClient {
  readonly close: () => Promise<void>;
  readonly request: <Method extends MethodName>(
    method: Method,
    params: Params<Method>,
  ) => Promise<RequestResult<Method>>;
  // Sends any text as one frame, valid or not, and returns the Host's response to it.
  readonly sendText: (text: string) => Promise<Response>;
  readonly takeRefusals: () => readonly OwnerlessRefusal[];
}

const frameSchema = z.tuple([z.looseObject({ data: z.string() })]);

const resultOf = <Method extends MethodName>(
  method: Method,
  arrival: Arrival,
): RequestResult<Method> => {
  if (arrival.arrived === "message") {
    return readResponseValue(method, arrival.message);
  }

  if (arrival.arrived === "refusal") {
    return { failure: arrival.refusal.failure, ok: false };
  }

  return {
    failure: { code: "connectionClosed", message: "The connection closed before the answer." },
    ok: false,
  };
};

// The id the Host will find in a text, read the way the Host reads it.
const readableIdOf = (text: string): string => {
  const reading = readClientMessage(text);

  return (reading.ok ? reading.value.id : reading.refusal.id) ?? noOwner;
};

const connectTestClient = async (url: string): Promise<TestClient> => {
  const socket = new WebSocket(url);
  const inbox = createInbox();

  const listen = async (): Promise<void> => {
    for await (const frame of on(socket, "message", { close: ["close"] })) {
      const [{ data }] = frameSchema.parse(frame);

      inbox.deliver(data);
    }

    inbox.close();
  };

  /* Waits until every frame the Host sent so far has arrived. The Host answers a message it
     refuses by its id and keeps its order, so when the answer to a message of an unknown kind
     comes, nothing sent before it is still on the way. */
  const settle = async (): Promise<void> => {
    const id = crypto.randomUUID();
    const answer = inbox.wait(id);

    socket.send(JSON.stringify({ id, kind: "settle" }));
    await answer;
  };

  await once(socket, "open");

  const listening = listen();

  return {
    close: async (): Promise<void> => {
      try {
        await settle();
      } finally {
        socket.close();
        await listening;
      }

      inbox.failOnUntakenRefusals();
    },
    request: async <Method extends MethodName>(
      method: Method,
      params: Params<Method>,
    ): Promise<RequestResult<Method>> => {
      const id = crypto.randomUUID();
      const arrival = inbox.wait(id);

      socket.send(writeMessage({ id, kind: "request", method, params }));

      return resultOf(method, await arrival);
    },
    sendText: async (text: string): Promise<Response> => {
      const arrival = inbox.wait(readableIdOf(text));

      socket.send(text);

      const answer = await arrival;

      if (answer.arrived !== "message") {
        throw new Error(`The Host's answer to this text did not arrive as a message: ${text}`);
      }

      return answer.message;
    },
    takeRefusals: inbox.takeRefusals,
  };
};

export { connectTestClient };

export type { RequestResult, TestClient };
