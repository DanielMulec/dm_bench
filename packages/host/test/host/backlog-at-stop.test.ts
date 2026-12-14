import { describe, expect, it } from "vitest";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { openRawClient } from "./raw-client.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { withHost } from "./with-host.ts";

/* A Client that has closed its connection while the Host still reads the frames it sent before:
   the Host takes a connection's close only after its frames, so it still counts the connection
   as open when it stops, and the connections' limit passes before it has read them. The Client
   closed, so the stop counts it as closed, not cut off; and the frames the Host gave up reading
   at the end of its stop raise nothing after it.

   The Client finishes its close before the stop, so that no race decides the count: the Host's
   WebSocket answers a close as soon as the close arrives, after the frames but long before they
   are read. Measured on 14 December 2026 on a quiet Mac, the Host read 300,000 frames in 2.7 s
   (9 µs a frame), and the Client's close came within about 0.3 s of the last frame sent. */

const backlog = 200_000;

const notAMessage = "x";

// Far shorter than the reading of the frames that wait when the Host stops.
const connectionsLimit = 100;

// Long enough for whatever the given-up frames would raise after the stop to come.
const afterTheStop = 200;

describe("the Host's stop, while a Client's frames still wait to be read", () => {
  it("counts the Client that closed as closed, and reports nothing after the stop", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withHost(
      { harness: new StandIn(), limits: { connections: connectionsLimit } },
      async (host: RunningHost) => {
        const raw = await openRawClient(host.url);

        for (const frame of Array.from({ length: backlog }, () => notAMessage)) {
          raw.send(frame);
        }

        await raw.close();

        const stopped = await host.stop();

        await sleep(afterTheStop);

        return stopped.connections;
      },
    );

    expect({ reported, seen }).toStrictEqual({ reported: [], seen: { closed: 1, cutOff: 0 } });
  });
});
