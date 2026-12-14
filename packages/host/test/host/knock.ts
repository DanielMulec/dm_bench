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

// An upgrade request whose first line is sent, and whose headers follow when the test says.
interface Upgrading {
  // Settles when the connection has closed, whichever side closed it.
  readonly closed: Readonly<Promise<"closed">>;
  // Ends the connection from the test's side.
  readonly end: () => void;
  /* Sends the rest of the request, and gives the Host's answer as soon as its head has come; a
     refusal with its body, once the Host has ended the socket. A WebSocket stays open, and what
     comes on it is read and dropped, so that its close is seen. */
  readonly finish: () => Promise<Answer>;
  // Reads nothing more, as a Client that hangs: the Host's frames and its close stay unread.
  readonly stopReading: () => void;
}

const switching = "HTTP/1.1 101";

/* Opens a TCP connection and sends the first line of an upgrade request, so that the Host has a
   request under way; the rest comes with `finish`, at a moment of the test's choosing. */
const beginUpgrade = async (url: string): Promise<Upgrading> => {
  const { host, pathname, port, search } = new URL(url.replace(/^ws:/v, "http:"));
  const socket = connect(Number(port), "127.0.0.1");
  const closed = Promise.withResolvers<"closed">();
  const answered = Promise.withResolvers<Answer>();
  const received: string[] = [];

  socket
    .setEncoding("utf8")
    .on("data", (chunk: string) => {
      received.push(chunk);

      if (received.join("").startsWith(switching)) {
        answered.resolve({ answer: "upgraded" });
      }
    })
    .once("close", () => {
      answered.resolve(answerIn(received.join("")));
      closed.resolve("closed");
    })
    .on("error", () => {
      // A reset ends the socket, which `closed` and the answer tell; it is no failure of the test.
    });
  await once(socket, "connect");
  socket.write(`GET ${pathname}${search} HTTP/1.1\r\n`);

  return {
    closed: closed.promise,
    end: (): void => {
      socket.destroy();
    },
    finish: async (): Promise<Answer> => {
      socket.write(restOf(host));

      const answer = await answered.promise;

      return answer;
    },
    stopReading: (): void => {
      socket.pause();
    },
  };
};

// An upgrade under way when the test does what it tests: the first line has reached the Host.
const knockSlowly = async (url: string): Promise<Upgrading> => {
  const upgrading = await beginUpgrade(url);

  await sleep(arrives);

  return upgrading;
};

/* Opens a WebSocket by hand and then reads nothing and answers nothing, as a Client that hangs
   does: the Host's close frame is never answered. Gives the function that ends it. */
const hangingWebSocket = async (url: string): Promise<() => void> => {
  const upgrading = await beginUpgrade(url);

  await upgrading.finish();
  upgrading.stopReading();

  return upgrading.end;
};

export { beginUpgrade, hangingWebSocket, knock, knockSlowly };

export type { Answer, Knock, Upgrading };
