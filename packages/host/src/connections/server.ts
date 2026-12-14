import type { AcceptedSocket, ServerArrival } from "./server-arrivals.ts";
import type { Background, Settled } from "#host/background/background.ts";
import type { HttpRefusal, Knock } from "./gate.ts";
import { arrivalSchema, serverArrivals } from "./server-arrivals.ts";
import { bodyOf, plainRequestRefusal, refusalText } from "./refusals.ts";
import type { Result } from "@dm-bench/contract";
import type { WebSocket } from "ws";
import { WebSocketServer } from "ws";
import { createServer } from "node:http";
import { once } from "node:events";
import { pending } from "#host/background/background.ts";
import { tokenParameter } from "./gate.ts";
import { z } from "zod";

/* The Host's server: HTTP on 127.0.0.1, on a port the system picks, whose upgrades become the
   WebSockets of the Clients. What the server hears is read as streams in the background and
   handed on as plain functions, so that no part of the Host outside this file holds one of
   Node's objects. It keeps every socket it accepted until that socket closes, so that the
   Host's stop can end each one. */

// An HTTP upgrade request, and what the Host can do with it.
interface Upgrade {
  // Opens the WebSocket and hands it on; the WebSocket library answers the upgrade.
  readonly adopt: (made: (webSocket: Readonly<WebSocket>) => void) => void;
  readonly destroy: () => void;
  readonly knock: Knock;
  // Answers with an HTTP refusal and ends the socket, so that no WebSocket exists.
  readonly refuse: (refusal: HttpRefusal) => void;
}

// A plain HTTP request, which the Host only answers.
interface PlainRequest {
  readonly answer: () => void;
}

// Where the server's events go.
interface ServerEvents {
  readonly failed: (reason: string) => void;
  readonly plainRequest: (request: PlainRequest) => void;
  readonly upgrade: (upgrade: Upgrade) => void;
}

interface ServerParts {
  readonly background: Readonly<Background>;
  readonly events: ServerEvents;
  // The largest message a Client may send, in bytes.
  readonly messageLimit: number;
}

const loopback = "127.0.0.1";

const anyFreePort = 0;

const addressSchema = z.object({ port: z.number() });

const cannotListen = (message: string): Result<number, "cannotListen"> => ({
  failure: { code: "cannotListen", message },
  ok: false,
});

const ignore = (): void => {
  // A socket that breaks only closes, and its close cleans up.
};

class HostServer {
  // The port the server listens on, or the reason it could not listen.
  public readonly listening: Readonly<Promise<Result<number, "cannotListen">>>;

  readonly #background: Readonly<Background>;

  readonly #events: ServerEvents;

  readonly #server = createServer();

  readonly #sockets = new Set<AcceptedSocket>();

  readonly #webSockets: WebSocketServer;

  public constructor({ background, events, messageLimit }: ServerParts) {
    this.#background = background;
    this.#events = events;
    this.#webSockets = new WebSocketServer({
      clientTracking: false,
      maxPayload: messageLimit,
      noServer: true,
    });
    this.#readArrivals();
    this.listening = this.#listen();
  }

  // Stops listening, and waits in the background until the server has closed.
  public close(): void {
    const closed = once(this.#server, "close");

    this.#server.close();
    this.#background.run({
      name: "the close of the Host's server",
      settled: (outcome) => {
        this.#reportIfFailed(outcome);
      },
      work: closed,
    });
  }

  // Destroys every socket the server accepted that is still open, WebSocket or not.
  public destroySockets(): void {
    for (const socket of this.#sockets) {
      socket.destroy();
    }
  }

  #listen(): Readonly<Promise<Result<number, "cannotListen">>> {
    const started = pending<Result<number, "cannotListen">>();
    const listening = once(this.#server, "listening");

    this.#server.listen(anyFreePort, loopback);
    this.#background.run({
      name: "the start of the Host's server",
      settled: (outcome) => {
        started.settle(this.#portOf(outcome));
      },
      work: listening,
    });

    return started.promise;
  }

  // A plain HTTP request is answered 426: the Host speaks only WebSocket.
  #plainRequest({ handed: [, response] }: ServerArrival<"request">): void {
    this.#events.plainRequest({
      answer: () => {
        // HTTP asks that a 426 name the protocol to switch to (RFC 9110, 15.5.22).
        response.writeHead(plainRequestRefusal.status, {
          Connection: "Upgrade",
          "Content-Type": "application/json",
          Upgrade: "websocket",
        });
        response.end(bodyOf(plainRequestRefusal));
      },
    });
  }

  /* Reads all that the server hands over, in the order it came, until the server has closed: an
     error of the listening server ends nothing, and every later arrival is still read. */
  #readArrivals(): void {
    this.#background.hear({
      each: ([{ data }]) => {
        if (data.kind === "connection") {
          this.#keepSocket(data);
        } else if (data.kind === "upgrade") {
          this.#upgrade(data);
        } else if (data.kind === "request") {
          this.#plainRequest(data);
        } else {
          this.#events.failed(data.handed);
        }
      },
      ended: (outcome) => {
        this.#reportIfFailed(outcome);
      },
      items: () => serverArrivals(this.#server),
      name: "what the Host's server hands over",
      promised: arrivalSchema,
    });
  }

  // Keeps a socket the server accepted until it closes, so that the Host's stop can end it.
  #keepSocket({ handed: [socket] }: ServerArrival<"connection">): void {
    this.#sockets.add(socket);
    socket.on("error", ignore);
    socket.once("close", () => {
      this.#sockets.delete(socket);
    });
  }

  #upgrade({ handed: [request, socket, head] }: ServerArrival<"upgrade">): void {
    this.#events.upgrade({
      adopt: (made) => {
        this.#webSockets.handleUpgrade(request, socket, head, made);
      },
      destroy: () => {
        socket.destroy();
      },
      knock: { origin: request.headers.origin, url: request.url },
      refuse: (refusal) => {
        socket.end(refusalText(refusal), () => {
          socket.destroy();
        });
      },
    });
  }

  // The port the server listens on, or why it does not.
  #portOf(outcome: Settled<unknown>): Result<number, "cannotListen"> {
    // Guards against the system refusing to listen on 127.0.0.1, which a test cannot bring about.
    if (!outcome.ok) {
      return cannotListen(outcome.reason);
    }

    const address = addressSchema.safeParse(this.#server.address());

    // Guards against Node giving an address without a port, which it gives only for a pipe.
    return address.success
      ? { ok: true, value: address.data.port }
      : cannotListen("The server gave no port.");
  }

  // Guards against Node failing the stream of the server's arrivals, or the server's close.
  #reportIfFailed(outcome: Settled<unknown>): void {
    if (!outcome.ok) {
      this.#events.failed(outcome.reason);
    }
  }
}

// The address a Client connects to, with the launch's token in it.
const addressOf = (port: number, token: string): string =>
  `ws://${loopback}:${port}/?${tokenParameter}=${token}`;

export { HostServer, addressOf };

export type { PlainRequest, Upgrade };
