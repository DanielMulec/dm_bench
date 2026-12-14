import type { Background, Settled } from "#host/background/background.ts";
import type { HttpRefusal, Knock } from "./gate.ts";
import { IncomingMessage, ServerResponse, createServer } from "node:http";
import { bodyOf, plainRequestRefusal, refusalText } from "./refusals.ts";
import { on, once } from "node:events";
import { Duplex } from "node:stream";
import type { Result } from "@dm-bench/contract";
import { Socket } from "node:net";
import type { WebSocket } from "ws";
import { WebSocketServer } from "ws";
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

const upgradeSchema = z.tuple([
  z.instanceof(IncomingMessage),
  z.instanceof(Duplex),
  z.instanceof(Buffer),
]);

const requestSchema = z.tuple([z.instanceof(IncomingMessage), z.instanceof(ServerResponse)]);

const connectionSchema = z.tuple([z.instanceof(Socket)]);

// Every stream of the server's events ends when the server has closed.
const untilClosed = { close: ["close"] };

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

  readonly #sockets = new Set<Socket>();

  readonly #webSockets: WebSocketServer;

  public constructor({ background, events, messageLimit }: ServerParts) {
    this.#background = background;
    this.#events = events;
    this.#webSockets = new WebSocketServer({
      clientTracking: false,
      maxPayload: messageLimit,
      noServer: true,
    });
    this.#readSockets();
    this.#readUpgrades();
    this.#readPlainRequests();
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

  #readPlainRequests(): void {
    this.#background.hear({
      each: (heard) => {
        const [, response] = heard();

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
      },
      ended: (outcome) => {
        this.#reportIfFailed(outcome);
      },
      items: () => on(this.#server, "request", untilClosed),
      name: "the plain requests to the Host's server",
      promised: requestSchema,
    });
  }

  #readSockets(): void {
    this.#background.hear({
      each: (heard) => {
        const [socket] = heard();

        this.#sockets.add(socket);
        socket.on("error", ignore);
        socket.once("close", () => {
          this.#sockets.delete(socket);
        });
      },
      ended: (outcome) => {
        this.#reportIfFailed(outcome);
      },
      items: () => on(this.#server, "connection", untilClosed),
      name: "the sockets of the Host's server",
      promised: connectionSchema,
    });
  }

  #readUpgrades(): void {
    this.#background.hear({
      each: (heard) => {
        const [request, socket, head] = heard();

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
      },
      ended: (outcome) => {
        this.#reportIfFailed(outcome);
      },
      items: () => on(this.#server, "upgrade", untilClosed),
      name: "the upgrades of the Host's server",
      promised: upgradeSchema,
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

  // Guards against Node failing a stream of the server's events, or the server's close.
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
