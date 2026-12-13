import type { FailureCode, MethodName, Params, Response, Result, Value } from "@dm-bench/contract";
import { on, once } from "node:events";
import { readHostMessage, readResponseValue, writeMessage } from "@dm-bench/contract";
import { z } from "zod";

/* The Client that every test of the Host acts through. It speaks the contract over a real
   WebSocket, with the WebSocket that Node and the browser both have built in, and checks every
   message from the Host with the Client's reader from the contract. */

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
}

const frameSchema = z.tuple([z.looseObject({ data: z.string() })]);

// The id of a response that answers a message whose id the Host could not read. No request has it.
const noOwner = "";

const connectTestClient = async (url: string): Promise<TestClient> => {
  const socket = new WebSocket(url);
  const answers = new Map<string, (response: Response) => void>();

  const receive = (text: string): void => {
    const reading = readHostMessage(text);

    if (reading.ok) {
      const owner = reading.value.id ?? noOwner;

      answers.get(owner)?.(reading.value);
      answers.delete(owner);
    }
  };

  const listen = async (): Promise<void> => {
    for await (const frame of on(socket, "message", { close: ["close"] })) {
      const [{ data }] = frameSchema.parse(frame);

      receive(data);
    }
  };

  await once(socket, "open");

  const listening = listen();

  return {
    close: async (): Promise<void> => {
      socket.close();
      await listening;
    },
    request: async <Method extends MethodName>(
      method: Method,
      params: Params<Method>,
    ): Promise<RequestResult<Method>> => {
      const id = crypto.randomUUID();
      const answer = Promise.withResolvers<RequestResult<Method>>();

      answers.set(id, (response) => {
        answer.resolve(readResponseValue(method, response));
      });
      socket.send(writeMessage({ id, kind: "request", method, params }));

      const result = await answer.promise;

      return result;
    },
  };
};

export { connectTestClient };
