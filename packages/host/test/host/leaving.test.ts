import { describe, expect, it } from "vitest";
import { liveWebSockets, liveWebSocketsOnceAt } from "#test/live-web-sockets.ts";
import { openRawClient } from "./raw-client.ts";
import { withSession } from "./with-host.ts";

/* A Client that attaches to a Session and cuts its connection at once leaves nothing of that
   connection in the Host. Its attach waits behind many frames when its close comes, so the Host
   takes the close while the attach is still unread; an attach taken after its close would make a
   Session keep a connection that is gone, and with it its WebSocket, for as long as the Host
   runs. The raw Clients themselves are gone by the time of the count, so each WebSocket more
   than before is one the Host kept. */

// Many more frames than the Host takes in a row before other events get their turn.
const framesAhead = 2000;

const leavers = 20;

// Well within the time limit of a test; the Host reads the frames of all leavers in far less.
const readLimit = 2000;

const notAMessage = "x";

const none = 0;

const one = 1;

/* Raw Clients, one after another: each sends the frames and cuts its connection at once. Once
   this has returned, nothing of the test holds them any more. */
const leave = async (url: string, frames: readonly string[], count: number): Promise<void> => {
  if (count > none) {
    const raw = await openRawClient(url);

    await raw.sendAndCut(frames);
    await leave(url, frames, count - one);
  }
};

describe("clients that attach and cut their connection at once", () => {
  it("leave no WebSocket behind in the Host", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ host, sessionId }) => {
      const before = liveWebSockets();

      const frames = [
        ...Array.from({ length: framesAhead }, () => notAMessage),
        JSON.stringify({ id: "attach-1", kind: "attach", sessionId }),
      ];

      await leave(host.url, frames, leavers);

      return { after: await liveWebSocketsOnceAt(before, readLimit), before };
    });

    expect(seen.after).toBe(seen.before);
  });
});
