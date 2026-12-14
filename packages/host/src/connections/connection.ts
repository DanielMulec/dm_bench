import type { ClientMessage, Refusal, Response } from "@dm-bench/contract";
import { readClientMessage, writeMessage, writeRefusal } from "@dm-bench/contract";
import type { Background } from "#host/background/background.ts";
import { WebSocket } from "ws";
import { arrivalsUntilClose } from "./arrivals.ts";
import { z } from "zod";

/* One Client's WebSocket. It reads each frame with the Host's reader from the contract, keeps the
   ids of the requests it still has to answer and the Sessions it is attached to, sends what the
   Host sends, and counts the pings its Client has not answered. What a frame means is the
   business of the Host's table. Its frames are read as a stream in the background, and its close
   is the end of that stream: the stream ends only after every frame that came before the close
   has been handed over, so no frame of a connection reaches the Host after its close. */

type Frame =
  | { readonly kind: "message"; readonly message: ClientMessage }
  | { readonly kind: "invalid"; readonly refusal: Refusal }
  | { readonly id: string; readonly kind: "duplicate" };

// Where the connection reports what its socket does. Each goes into the Host's line.
interface ConnectionEvents {
  readonly broke: (connection: Readonly<Connection>) => void;
  readonly closed: (connection: Readonly<Connection>) => void;
  readonly frame: (connection: Readonly<Connection>, frame: Frame) => void;
  readonly pong: (connection: Readonly<Connection>) => void;
}

const goingAway = 1001;

const noneUnanswered = 0;

// The WebSocket library gives every message as one Buffer, and says whether it was binary.
const socketMessageSchema = z.tuple([z.instanceof(Buffer), z.boolean()]).readonly();

// The connection hands both on as what one arrival handed over (arrivals.ts).
const arrivedMessage = z.object({ handed: socketMessageSchema, kind: z.literal("message") });

const messageSchema = z.tuple([z.object({ data: arrivedMessage }).readonly()]).readonly();

const notText: Refusal = {
  failure: { code: "invalidMessage", message: "A frame must be text; this one was binary." },
};

class Connection {
  // How to detach this connection from each Session it is attached to, by the Session's id.
  readonly #attachedTo = new Map<string, () => void>();

  readonly #held = new Set<string>();

  readonly #socket: Readonly<WebSocket>;

  #unanswered = noneUnanswered;

  public constructor(
    socket: Readonly<WebSocket>,
    events: ConnectionEvents,
    background: Readonly<Background>,
  ) {
    this.#socket = socket;
    socket.on("pong", () => {
      events.pong(this);
    });
    // The WebSocket library reports a broken frame or socket here, and then closes it itself.
    socket.on("error", () => {
      events.broke(this);
    });
    background.hear({
      each: ([
        {
          data: {
            handed: [data, isBinary],
          },
        },
      ]) => {
        events.frame(
          this,
          isBinary ? { kind: "invalid", refusal: notText } : this.#read(data.toString("utf8")),
        );
      },
      ended: () => {
        events.closed(this);
      },
      // The frames end only at the socket's close, after every frame before it, not at its error.
      items: () => arrivalsUntilClose(socket, ["message"]),
      name: "the frames of a connection",
      promised: messageSchema,
    });
  }

  /* Whether the socket has closed. Its frames may still wait to be read then: the Host takes the
     connection's close only after them. */
  public get socketClosed(): boolean {
    return this.#socket.readyState === WebSocket.CLOSED;
  }

  public get unanswered(): number {
    return this.#unanswered;
  }

  public answered(): void {
    this.#unanswered = noneUnanswered;
  }

  // Keeps how to detach this connection from a Session, for when the connection goes.
  public attachTo(sessionId: string, detach: () => void): void {
    this.#attachedTo.set(sessionId, detach);
  }

  // How to detach this connection from each Session it is attached to.
  public attachments(): readonly (() => void)[] {
    return [...this.#attachedTo.values()];
  }

  public close(): void {
    this.#socket.close(goingAway, "The Host is stopping.");
  }

  // Ends the connection at once, without waiting for the Client's part of the close.
  public cutOff(): void {
    this.#socket.terminate();
  }

  // A request whose answer comes later keeps its id here until then.
  public hold(id: string): void {
    this.#held.add(id);
  }

  public isOpen(): boolean {
    return this.#socket.readyState === WebSocket.OPEN;
  }

  // Pings the Client; a pong sets the count of unanswered pings back to zero.
  public ping(): void {
    this.#unanswered += 1;
    this.#socket.ping();
  }

  public refuse(refusal: Refusal): void {
    this.send(writeRefusal(refusal));
  }

  // Answers a request or an attach of this connection, which always has its id.
  public respond(response: Response & { readonly id: string }): void {
    this.#held.delete(response.id);
    this.send(writeMessage(response));
  }

  public send(text: string): void {
    if (this.isOpen()) {
      this.#socket.send(text);
    }
  }

  /* A frame whose id is still held is refused without that id, valid or not, so that the request
     that holds the id still gets its one response with it (ADR 0014). */
  #read(text: string): Frame {
    const reading = readClientMessage(text);
    const id = (reading.ok ? reading.value.id : reading.refusal.id) ?? "";

    if (this.#held.has(id)) {
      return { id, kind: "duplicate" };
    }

    return reading.ok
      ? { kind: "message", message: reading.value }
      : { kind: "invalid", refusal: reading.refusal };
  }
}

export { Connection };

export type { ConnectionEvents, Frame };
