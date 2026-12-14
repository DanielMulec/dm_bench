import type { ClientMessage, Reading } from "@dm-bench/contract";
import { on, once } from "node:events";
import { readClientMessage, writeRefusal } from "@dm-bench/contract";
import type { WebSocket as PeerSocket } from "ws";
import { WebSocketServer } from "ws";
import { z } from "zod";

/* The Host's side for the tests of the test Client, while there is no Host. It is not a Host: it
   has no Sessions and no state. It reads every frame with the Host's own reader from the
   contract, answers a message it refuses the way the Host does, and answers every other message
   by the test's script. */

// The frames the peer sends back for a message it read.
type Script = (message: ClientMessage) => readonly string[];

interface ScriptedPeer {
  // Every frame the peer received, as the Host's reader read it.
  readonly received: () => readonly Reading<ClientMessage>[];
  // Sends frames of the test's choosing, in order, to every connected Client once one has connected.
  readonly send: (...texts: readonly string[]) => Promise<void>;
  // Sends a text as a binary frame, which the contract does not allow.
  readonly sendBinary: (text: string) => Promise<void>;
  readonly stop: () => Promise<void>;
  readonly url: string;
}

const anyFreePort = 0;

const none = 0;

const frameSchema = z.tuple([z.instanceof(Buffer), z.boolean()]);

// The Host's side reads only text frames: one text frame holds one message.
const readFrame = (text: string, isBinary: boolean): Reading<ClientMessage> =>
  isBinary
    ? {
        ok: false,
        refusal: { failure: { code: "invalidMessage", message: "A frame must be text." } },
      }
    : readClientMessage(text);

/* The peer's conversations with its Clients: it reads every frame, answers by the script, and
   keeps what it read. A script that throws ends its connection, and the peer's stop fails with
   its error, so that the test sees it and no rejection is left that nobody handles (E9). */
class Conversations {
  public readonly readings: Reading<ClientMessage>[] = [];

  public readonly sockets = new Set<Readonly<PeerSocket>>();

  readonly #failures: unknown[] = [];

  readonly #running: Promise<void>[] = [];

  readonly #script: Script;

  public constructor(script: Script) {
    this.#script = script;
  }

  public begin(socket: Readonly<PeerSocket>): void {
    this.sockets.add(socket);
    this.#running.push(this.#converse(socket));
  }

  // Closes every connection and waits until each conversation has ended.
  public async end(): Promise<void> {
    for (const socket of this.sockets) {
      socket.close();
    }

    await Promise.all(this.#running);
  }

  public failIfTheScriptThrew(): void {
    const [failure] = this.#failures;

    if (this.#failures.length > none) {
      throw failure;
    }
  }

  #answer(socket: Readonly<PeerSocket>, text: string, isBinary: boolean): void {
    const reading = readFrame(text, isBinary);
    const answers = reading.ok ? this.#script(reading.value) : [writeRefusal(reading.refusal)];

    this.readings.push(reading);

    for (const answer of answers) {
      socket.send(answer);
    }
  }

  async #converse(socket: Readonly<PeerSocket>): Promise<void> {
    try {
      for await (const frame of on(socket, "message", { close: ["close"] })) {
        const [data, isBinary] = frameSchema.parse(frame);

        this.#answer(socket, data.toString("utf8"), isBinary);
      }
    } catch (error) {
      this.#failures.push(error);
      socket.terminate();
    }
  }
}

const startScriptedPeer = async (script: Script): Promise<ScriptedPeer> => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: anyFreePort });
  const conversations = new Conversations(script);
  const firstConnection = Promise.withResolvers<Readonly<PeerSocket>>();

  server.on("connection", (socket: Readonly<PeerSocket>) => {
    conversations.begin(socket);
    firstConnection.resolve(socket);
  });

  await once(server, "listening");

  const address = z.object({ port: z.number() }).parse(server.address());

  return {
    received: () => [...conversations.readings],
    send: async (...texts: readonly string[]): Promise<void> => {
      await firstConnection.promise;

      for (const socket of conversations.sockets) {
        for (const text of texts) {
          socket.send(text);
        }
      }
    },
    sendBinary: async (text: string): Promise<void> => {
      await firstConnection.promise;

      for (const socket of conversations.sockets) {
        socket.send(Buffer.from(text), { binary: true });
      }
    },
    stop: async (): Promise<void> => {
      await conversations.end();
      server.close();
      conversations.failIfTheScriptThrew();
    },
    url: `ws://127.0.0.1:${address.port}`,
  };
};

export { startScriptedPeer };

export type { Script, ScriptedPeer };
