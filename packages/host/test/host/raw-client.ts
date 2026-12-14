import { WebSocket } from "ws";
import { once } from "node:events";
import { z } from "zod";

/* A WebSocket to the Host from the `ws` library, for what the test Client cannot do: send a
   frame of any size, and stay silent when the Host pings, or answer only one ping. It counts the
   pings that came, and tells how its connection closed, as the Client saw it. */

// How a connection closed: the close code and the reason the other side gave.
interface Closed {
  readonly code: number;
  readonly reason: string;
}

interface RawOptions {
  /* Which of the Host's pings the client answers: every one, as a WebSocket library does by
     itself, none, or only the ping with this number, counted from one. */
  readonly answers: "every ping" | "no ping" | number;
}

const none = 0;

const onePing = 1;

const closeSchema = z.tuple([z.number(), z.instanceof(Buffer)]);

const messageSchema = z.tuple([z.instanceof(Buffer)]).rest(z.unknown());

// A client that answers pings, as a WebSocket library does by itself.
const answering: RawOptions = { answers: "every ping" };

// The WebSocket reports an error before it closes; the close says how it ended.
const ignore = (): void => {
  // Nothing to do: the close follows.
};

class RawClient {
  readonly #closed = Promise.withResolvers<Closed>();

  readonly #socket: WebSocket;

  readonly #unread: string[] = [];

  readonly #waiting: ((text: string) => void)[] = [];

  #open = true;

  #pings = none;

  public constructor(socket: Readonly<WebSocket>, { answers }: RawOptions) {
    this.#socket = socket;
    socket.on("error", ignore);
    socket.on("ping", () => {
      this.#pings += onePing;

      if (this.#pings === answers) {
        socket.pong();
      }
    });
    socket.on("message", (...frame: readonly unknown[]) => {
      const [data] = messageSchema.parse(frame);

      this.#arrived(data.toString("utf8"));
    });
    socket.on("close", (...close: readonly unknown[]) => {
      const [code, reason] = closeSchema.parse(close);

      this.#open = false;
      this.#closed.resolve({ code, reason: reason.toString("utf8") });

      for (const waiter of this.#waiting.splice(none)) {
        waiter("closed");
      }
    });
  }

  // How the connection closed, once it has.
  public get closed(): Readonly<Promise<Closed>> {
    return this.#closed.promise;
  }

  // How many pings of the Host have come.
  public get pings(): number {
    return this.#pings;
  }

  public async close(): Promise<Closed> {
    this.#socket.close();

    const closed = await this.#closed.promise;

    return closed;
  }

  // The text of the next frame not read yet, as soon as it has come; "closed" when none will come.
  public async next(): Promise<string> {
    const arrived = Promise.withResolvers<string>();

    if (this.#unread.length > none) {
      arrived.resolve(this.#unread.shift() ?? "");
    } else if (this.#open) {
      this.#waiting.push(arrived.resolve);
    } else {
      arrived.resolve("closed");
    }

    const text = await arrived.promise;

    return text;
  }

  public send(text: string): void {
    this.#socket.send(text);
  }

  /* Sends the frames, waits until the last has been written to the socket, and then cuts the
     connection at once, without a close of the WebSocket; gives how it closed. */
  public async sendAndCut(texts: readonly string[]): Promise<Closed> {
    const written = texts.map(async (text) => {
      const sent = Promise.withResolvers<"written">();

      this.#socket.send(text, () => {
        sent.resolve("written");
      });

      const done = await sent.promise;

      return done;
    });

    await Promise.all(written);
    this.#socket.terminate();

    const closed = await this.#closed.promise;

    return closed;
  }

  #arrived(text: string): void {
    const waiter = this.#waiting.shift();

    if (waiter) {
      waiter(text);
    } else {
      this.#unread.push(text);
    }
  }
}

const openRawClient = async (url: string, options: RawOptions = answering): Promise<RawClient> => {
  const socket = new WebSocket(url, { autoPong: options.answers === "every ping" });
  const client = new RawClient(socket, options);

  await once(socket, "open");

  return client;
};

export { openRawClient };

export type { RawClient };
