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

const frameSchema = z.tuple([z.instanceof(Buffer), z.boolean()]);

// The Host's side reads only text frames: one text frame holds one message.
const readFrame = (text: string, isBinary: boolean): Reading<ClientMessage> =>
  isBinary
    ? {
        ok: false,
        refusal: { failure: { code: "invalidMessage", message: "A frame must be text." } },
      }
    : readClientMessage(text);

const startScriptedPeer = async (script: Script): Promise<ScriptedPeer> => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: anyFreePort });
  const sockets = new Set<Readonly<PeerSocket>>();
  const readings: Reading<ClientMessage>[] = [];
  const conversations: Promise<void>[] = [];
  const firstConnection = Promise.withResolvers<Readonly<PeerSocket>>();

  const converse = async (socket: Readonly<PeerSocket>): Promise<void> => {
    for await (const frame of on(socket, "message", { close: ["close"] })) {
      const [data, isBinary] = frameSchema.parse(frame);
      const reading = readFrame(data.toString("utf8"), isBinary);
      const answers = reading.ok ? script(reading.value) : [writeRefusal(reading.refusal)];

      readings.push(reading);

      for (const answer of answers) {
        socket.send(answer);
      }
    }
  };

  server.on("connection", (socket: Readonly<PeerSocket>) => {
    sockets.add(socket);
    conversations.push(converse(socket));
    firstConnection.resolve(socket);
  });

  await once(server, "listening");

  const address = z.object({ port: z.number() }).parse(server.address());

  return {
    received: () => [...readings],
    send: async (...texts: readonly string[]): Promise<void> => {
      await firstConnection.promise;

      for (const socket of sockets) {
        for (const text of texts) {
          socket.send(text);
        }
      }
    },
    sendBinary: async (text: string): Promise<void> => {
      await firstConnection.promise;

      for (const socket of sockets) {
        socket.send(Buffer.from(text), { binary: true });
      }
    },
    stop: async (): Promise<void> => {
      for (const socket of sockets) {
        socket.close();
      }

      await Promise.all(conversations);
      server.close();
    },
    url: `ws://127.0.0.1:${address.port}`,
  };
};

export { startScriptedPeer };

export type { Script, ScriptedPeer };
