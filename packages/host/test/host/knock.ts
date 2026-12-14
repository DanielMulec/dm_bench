import { IncomingMessage, request } from "node:http";
import { Duplex } from "node:stream";
import { connect } from "node:net";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { text } from "node:stream/consumers";
import { z } from "zod";

/* An upgrade request sent by hand, as a program that connects without a WebSocket library would
   send it, so that a test can read the HTTP status and body with which the Host refuses one.
   The WebSocket that the Node runtime has built in only reports that a connection failed. */

// What the Host answered: an HTTP refusal, or the switch to a WebSocket.
type Answer =
  | { readonly answer: "refused"; readonly body: string; readonly status: number }
  | { readonly answer: "closed" }
  | { readonly answer: "upgraded" };

// An upgrade request whose first line is sent, and whose headers follow when the test says.
interface SlowKnock {
  readonly finish: () => Promise<Answer>;
  // Sends the rest of the request and then neither reads nor answers; gives what ends the socket.
  readonly hang: () => Promise<() => void>;
}

interface Knock {
  // The Origin header, as a page in a browser sends it.
  readonly origin?: string;
  // Sends a plain GET without asking for an upgrade.
  readonly plain?: boolean;
}

const websocketVersion = "13";

const keyBytes = 16;

const noStatus = 0;

// Long enough for a line sent on 127.0.0.1 to reach the Host.
const arrives = 50;

const responseSchema = z.tuple([z.instanceof(IncomingMessage)]);

const upgradeSchema = z
  .tuple([z.instanceof(IncomingMessage), z.instanceof(Duplex)])
  .rest(z.unknown());

const headersOf = ({ origin = "", plain = false }: Knock): Headers => {
  const headers = new Headers();

  if (!plain) {
    headers.set("Connection", "Upgrade");
    headers.set("Upgrade", "websocket");
    headers.set("Sec-WebSocket-Key", randomBytes(keyBytes).toString("base64"));
    headers.set("Sec-WebSocket-Version", websocketVersion);
  }

  if (origin !== "") {
    headers.set("Origin", origin);
  }

  return headers;
};

// The Host's answer, read from the response or the upgrade that came.
const answerOf = async (items: readonly unknown[]): Promise<Answer> => {
  const upgrade = upgradeSchema.safeParse(items);

  if (upgrade.success) {
    const [, socket] = upgrade.data;

    socket.destroy();

    return { answer: "upgraded" };
  }

  const [response] = responseSchema.parse(items);
  const body = await text(response);

  return { answer: "refused", body, status: response.statusCode ?? noStatus };
};

const knock = async (url: string, how: Knock = {}): Promise<Answer> => {
  const sent = request(url.replace(/^ws:/v, "http:"), {
    headers: Object.fromEntries(headersOf(how)),
  });

  // Promise.race handles the rejection of the event that does not come, when the request ends.
  const answered = Promise.race([once(sent, "response"), once(sent, "upgrade")]);

  sent.end();

  const answer = await answerOf(await answered);

  return answer;
};

// The answer as raw HTTP text: its status line, and its body after the head.
const answerIn = (raw: string): Answer => {
  const [head = "", body = ""] = raw.split("\r\n\r\n");
  const status = Number(/^HTTP\/1\.1 (?<status>\d+)/v.exec(head)?.groups?.["status"] ?? noStatus);

  return status === noStatus ? { answer: "closed" } : { answer: "refused", body, status };
};

// The headers of an upgrade request after its first line.
const restOf = (host: string): string => {
  const head = [`Host: ${host}`];

  for (const [name, value] of headersOf({})) {
    head.push(`${name}: ${value}`);
  }

  return `${head.join("\r\n")}\r\n\r\n`;
};

/* Opens a TCP connection and sends the first line of an upgrade request, so that the Host has a
   request under way; the rest comes with `finish`, at a moment of the test's choosing. */
const knockSlowly = async (url: string): Promise<SlowKnock> => {
  const { host, pathname, port, search } = new URL(url.replace(/^ws:/v, "http:"));
  const socket = connect(Number(port), "127.0.0.1");

  await once(socket, "connect");
  socket.write(`GET ${pathname}${search} HTTP/1.1\r\n`);
  await sleep(arrives);

  return {
    finish: async (): Promise<Answer> => {
      socket.write(restOf(host));

      const raw = await text(socket);

      return answerIn(raw);
    },
    hang: async (): Promise<() => void> => {
      const switched = once(socket, "data");

      socket.write(restOf(host));
      await switched;
      socket.pause();

      return (): void => {
        socket.destroy();
      };
    },
  };
};

/* Opens a WebSocket by hand and then reads nothing and answers nothing, as a Client that hangs
   does: the Host's close frame is never answered. Gives the function that ends it. */
const hangingWebSocket = async (url: string): Promise<() => void> => {
  const slow = await knockSlowly(url);
  const end = await slow.hang();

  return end;
};

export { hangingWebSocket, knock, knockSlowly };

export type { Answer, Knock };
