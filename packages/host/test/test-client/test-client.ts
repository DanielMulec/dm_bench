import type { Arrival, Listener, OwnerlessRefusal } from "./inbox.ts";
import type {
  FailureCode,
  MethodName,
  Params,
  Response,
  Result,
  SessionState,
  SessionView,
  Value,
} from "@dm-bench/contract";
import { Inbox, noOwner } from "./inbox.ts";
import {
  readClientMessage,
  readResponseValue,
  writeMessage,
  writeRequest,
} from "@dm-bench/contract";
import type { AttachResult } from "./sessions.ts";
import type { Heard } from "./hearing.ts";
import { Sessions } from "./sessions.ts";
import { hear } from "./hearing.ts";
import { on } from "node:events";
import { z } from "zod";

/* The Client that every test of the Host acts through. It speaks the contract over a real
   WebSocket, with the WebSocket that Node and the browser both have built in, checks every
   message from the Host with the Client's reader from the contract, and follows each Session it
   attached to with the contract's own code.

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

const frameSchema = z.tuple([z.looseObject({ data: z.string() })]);

const resultOf = <Method extends MethodName>(
  method: Method,
  arrival: Arrival,
): RequestResult<Method> => {
  if (arrival.arrived === "message") {
    return arrival.message.kind === "response"
      ? readResponseValue(method, arrival.message)
      : { failure: { code: "invalidMessage", message: "A request got a snapshot." }, ok: false };
  }

  if (arrival.arrived === "refusal") {
    return { failure: arrival.refusal.failure, ok: false };
  }

  return {
    failure: { code: "connectionClosed", message: "The connection closed before the answer." },
    ok: false,
  };
};

const resultHeard = <Method extends MethodName>(
  method: Method,
  arrival: Arrival,
): Heard<RequestResult<Method>> => ({ heard: "value", value: resultOf(method, arrival) });

/* The result of a request about a Session, and the state that Session had in this Client's view
   when the answer arrived, before any later message; "unknown" when it follows no such Session. */
interface Seeing<Method extends MethodName> {
  readonly result: RequestResult<Method>;
  readonly state: SessionState | "unknown";
}

// The id the Host will find in a text, read the way the Host reads it.
const readableIdOf = (text: string): string => {
  const reading = readClientMessage(text);

  return (reading.ok ? reading.value.id : reading.refusal.id) ?? noOwner;
};

const responseTo =
  (text: string) =>
  (arrival: Arrival): Heard<Response> =>
    arrival.arrived === "message" && arrival.message.kind === "response"
      ? { heard: "value", value: arrival.message }
      : {
          description: `The Host's answer to this text was no response: ${text}`,
          heard: "failure",
        };

interface TestClient {
  readonly attach: (sessionId: string) => Promise<AttachResult>;
  readonly close: () => Promise<void>;
  // Waits until the connection has closed, whichever side closed it.
  readonly closed: () => Promise<"closed">;
  // Closes at once, without waiting for the answers still to come; they end as connectionClosed.
  readonly leave: () => Promise<void>;
  readonly request: <Method extends MethodName>(
    method: Method,
    params: Params<Method>,
  ) => Promise<RequestResult<Method>>;
  // The same, with the state of the Session in this Client's view when the answer arrived.
  readonly requestSeeing: <Method extends MethodName>(
    method: Method,
    params: Params<Method>,
    sessionId: string,
  ) => Promise<Seeing<Method>>;
  // Sends any text as one frame, valid or not, and returns the Host's response to it.
  readonly sendText: (text: string) => Promise<Response>;
  // Sends a text as a binary frame, which the contract does not allow, and returns the answer.
  readonly sendBinary: (text: string) => Promise<Response>;
  // Waits until every frame the Host sent so far has arrived.
  readonly settle: () => Promise<void>;
  readonly takeRefusals: () => readonly OwnerlessRefusal[];
  readonly view: (sessionId: string) => Result<SessionView, "invalidMessage">;
  // Waits until the view of a Session the test Client follows meets the condition.
  readonly waitForView: (
    sessionId: string,
    condition: (view: SessionView) => boolean,
  ) => Promise<SessionView>;
}

/* The Host refuses a message of an unknown kind by its id. Any other answer is a failure of the
   Host, and an answer that never comes because the connection closed leaves nothing to wait for. */
const settledBy =
  (id: string) =>
  (arrival: Arrival): Heard<string> => {
    const refused =
      arrival.arrived === "message" &&
      arrival.message.kind === "response" &&
      !arrival.message.ok &&
      arrival.message.failure.code === "invalidMessage";

    return refused || arrival.arrived === "closed"
      ? { heard: "value", value: id }
      : {
          description: `The Host did not refuse the message ${id} of an unknown kind.`,
          heard: "failure",
        };
  };

class WebSocketTestClient implements TestClient {
  readonly #inbox: Inbox;

  readonly #listening: Promise<void>;

  readonly #sessions = new Sessions();

  readonly #socket: WebSocket;

  public constructor(socket: Readonly<WebSocket>) {
    this.#socket = socket;
    this.#inbox = new Inbox((event) => this.#sessions.takeEvent(event));
    this.#listening = this.#listen();
  }

  public async attach(sessionId: string): Promise<AttachResult> {
    const id = crypto.randomUUID();

    const result = await hear(this.#listenFor(id), this.#sessions.attaching(sessionId), () => {
      this.#socket.send(writeMessage({ id, kind: "attach", sessionId }));
    });

    return result;
  }

  public async close(): Promise<void> {
    try {
      await this.settle();
    } finally {
      this.#socket.close();
      await this.#listening;
    }

    this.#inbox.failOnUntakenRefusals();
  }

  public async closed(): Promise<"closed"> {
    await this.#listening;

    return "closed";
  }

  public async leave(): Promise<void> {
    this.#socket.close();
    await this.#listening;
    this.#inbox.failOnUntakenRefusals();
  }

  public async request<Method extends MethodName>(
    method: Method,
    params: Params<Method>,
  ): Promise<RequestResult<Method>> {
    const result = await this.#ask(method, params, (arrival) => resultHeard(method, arrival));

    return result;
  }

  public async requestSeeing<Method extends MethodName>(
    method: Method,
    params: Params<Method>,
    sessionId: string,
  ): Promise<Seeing<Method>> {
    const seeing = await this.#ask(method, params, (arrival): Heard<Seeing<Method>> => {
      const view = this.view(sessionId);

      return {
        heard: "value",
        value: {
          result: resultOf(method, arrival),
          state: view.ok ? view.value.state : "unknown",
        },
      };
    });

    return seeing;
  }

  public async sendBinary(text: string): Promise<Response> {
    const response = await hear(this.#listenFor(noOwner), responseTo(text), () => {
      this.#socket.send(new TextEncoder().encode(text));
    });

    return response;
  }

  public async sendText(text: string): Promise<Response> {
    const response = await hear(this.#listenFor(readableIdOf(text)), responseTo(text), () => {
      this.#socket.send(text);
    });

    return response;
  }

  public takeRefusals(): readonly OwnerlessRefusal[] {
    return this.#inbox.takeRefusals();
  }

  public view(sessionId: string): Result<SessionView, "invalidMessage"> {
    return this.#sessions.view(sessionId);
  }

  public async waitForView(
    sessionId: string,
    condition: (view: SessionView) => boolean,
  ): Promise<SessionView> {
    const meetsCondition = (): Heard<SessionView> => {
      const now = this.view(sessionId);

      return now.ok && condition(now.value)
        ? { heard: "value", value: now.value }
        : { heard: "nothing yet" };
    };

    const view = await hear(
      (listener) => {
        this.#inbox.failOnUntakenRefusals();

        if (listener({ arrived: "event" }) === "more") {
          this.#inbox.listenToEvents(listener);
        }
      },
      (arrival) =>
        arrival.arrived === "closed"
          ? { description: "The connection closed before the view met it.", heard: "failure" }
          : meetsCondition(),
      () => {
        // A wait for a view sends nothing; it listens to what changes the view.
      },
    );

    return view;
  }

  async #listen(): Promise<void> {
    for await (const frame of on(this.#socket, "message", { close: ["close"] })) {
      const text = frameSchema.safeParse(frame);

      if (text.success) {
        const [{ data }] = text.data;

        this.#inbox.deliver(data);
      } else {
        this.#inbox.refuseFrame("A frame must be text; the Host sent a binary frame.");
      }
    }

    this.#inbox.close();
  }

  // Sends a request under an id of its own, and gives its answer as `interpret` reads it.
  async #ask<Method extends MethodName, Answer>(
    method: Method,
    params: Params<Method>,
    interpret: (arrival: Arrival) => Heard<Answer>,
  ): Promise<Answer> {
    const id = crypto.randomUUID();

    const value = await hear(this.#listenFor(id), interpret, () => {
      this.#socket.send(writeRequest({ id, kind: "request", method, params }));
    });

    return value;
  }

  #listenFor(owner: string): (listener: Listener) => void {
    return (listener) => {
      this.#inbox.listenFor(owner, listener);
    };
  }

  /* Waits until every frame the Host sent so far has arrived. The Host answers a message it
     refuses by its id and keeps its order, so when the answer to a message of an unknown kind
     comes, nothing sent before it is still on the way. */
  public async settle(): Promise<void> {
    const id = crypto.randomUUID();
    await hear(this.#listenFor(id), settledBy(id), () => {
      this.#socket.send(JSON.stringify({ id, kind: "settle" }));
    });
  }
}

/* Connects to the Host, or fails when the connection is refused. A WebSocket that is refused
   reports an error and then closes, and never opens, so the connect waits for whichever comes. */
const connectTestClient = async (url: string): Promise<TestClient> => {
  const socket = new WebSocket(url);
  const opened = Promise.withResolvers<"failed" | "open">();

  socket.addEventListener(
    "open",
    () => {
      opened.resolve("open");
    },
    { once: true },
  );
  socket.addEventListener(
    "error",
    () => {
      opened.resolve("failed");
    },
    { once: true },
  );

  if ((await opened.promise) === "failed") {
    throw new Error(`The test Client could not connect to ${url}.`);
  }

  return new WebSocketTestClient(socket);
};

export { connectTestClient };

export type { RequestResult, Seeing, TestClient };
