import { describe, expect, it } from "vitest";
import { on, once } from "node:events";
import { Duplex } from "node:stream";
import { connectTestClient } from "./test-client.ts";
import { createServer } from "node:http";
import { z } from "zod";

/* The test Client's connect, against a server that refuses every WebSocket at the upgrade. */

const refusal = "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";

const anyFreePort = 0;

const upgradeSchema = z.tuple([z.unknown(), z.instanceof(Duplex)]).rest(z.unknown());

const withRefusingServer = async <Seen>(act: (url: string) => Promise<Seen>): Promise<Seen> => {
  const server = createServer();

  const refusing = (async (): Promise<void> => {
    for await (const upgrade of on(server, "upgrade", { close: ["close"] })) {
      const [, socket] = upgradeSchema.parse(upgrade);

      socket.end(refusal);
    }
  })();

  server.listen(anyFreePort, "127.0.0.1");
  await once(server, "listening");

  const { port } = z.object({ port: z.number() }).parse(server.address());

  try {
    const seen = await act(`ws://127.0.0.1:${port}/`);

    return seen;
  } finally {
    server.close();
    await refusing;
  }
};

const connectionFailure = async (url: string): Promise<string> => {
  try {
    await connectTestClient(url);

    return "connected";
  } catch (error) {
    return String(error);
  }
};

describe("connecting the test Client", () => {
  it("fails when the server refuses the WebSocket, instead of waiting for ever", async () => {
    expect.hasAssertions();

    const failure = await withRefusingServer(connectionFailure);

    expect(failure).toContain("could not connect");
  });
});
