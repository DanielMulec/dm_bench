import { describe, expect, it } from "vitest";
import { readHostMessage, smallestMessageLimit, writeRequest } from "@dm-bench/contract";
import type { RawClient } from "./raw-client.ts";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { openRawClient } from "./raw-client.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { withHost } from "./with-host.ts";
import { within } from "./steps.ts";

/* The two protections of a connection that is let in: no message above the limit reaches the
   Host, and a Client that answers no ping is cut off, so that the Host's send buffer cannot grow
   without end. */

const messageLimit = 4096;

const oneByte = 1;

const heartbeat = 40;

// Long enough for many pings, far less than a test's time limit.
const intervals = 8;

// A hold of the thread this many intervals long makes the tick after it late.
const intervalsHeld = 2.5;

const holds = 6;

const aMoment = 1;

const once = 1;

const none = 0;

const manyIntervals = heartbeat * intervals;

// The text of an addProject request whose frame is exactly `length` bytes long.
const requestOfLength = (length: number): string => {
  const bare = writeRequest({
    id: "at-the-limit",
    kind: "request",
    method: "addProject",
    params: { path: "" },
  });

  return writeRequest({
    id: "at-the-limit",
    kind: "request",
    method: "addProject",
    params: { path: "p".repeat(length - Buffer.byteLength(bare)) },
  });
};

// Runs the test's act on a Host with a short heartbeat and a raw client that answers no ping.
const withSilentClient = async <Seen>(
  act: (silent: Readonly<RawClient>) => Promise<Seen>,
): Promise<{ readonly seen: Seen }> => {
  const { seen } = await withHost(
    { harness: new StandIn(), limits: { heartbeat } },
    async (host: RunningHost) => {
      const silent = await openRawClient(host.url, { answersPings: false });
      const done = await act(silent);

      return done;
    },
  );

  return { seen };
};

// Whether the Host still answers the Client: it sends a request and reads the kind of the answer.
const answers = async (client: Readonly<RawClient>): Promise<string> => {
  client.send(
    writeRequest({ id: "alive", kind: "request", method: "addProject", params: { path: "/a" } }),
  );

  const answer = readHostMessage(await client.next());

  return answer.ok ? answer.value.kind : "unreadable";
};

// Holds the thread, and with it the Host's timers, as a Mac that sleeps does.
const holdTheThread = (ms: number): number => {
  const until = performance.now() + ms;
  let spins = none;

  while (performance.now() < until) {
    spins += once;
  }

  return spins;
};

// Holds the thread again and again, each time longer than one and a half intervals, so that every tick comes late.
const sleepLikeAMac = async (times: number): Promise<void> => {
  if (times === none) {
    return;
  }

  holdTheThread(heartbeat * intervalsHeld);
  await sleep(aMoment);
  await sleepLikeAMac(times - once);
};

describe("the size of a message", () => {
  it("closes the connection with 1009 when a message is above the limit, and goes on serving", async () => {
    expect.hasAssertions();

    const { reported, seen } = await withHost(
      { harness: new StandIn(), limits: { message: messageLimit } },
      async (host: RunningHost) => {
        const raw = await openRawClient(host.url);

        raw.send(`${"x".repeat(messageLimit)}x`);

        const closed = await within(manyIntervals, raw.closed, "still open");
        const next = await connectTestClient(host.url);
        const project = await next.request("addProject", { path: "/tmp/next" });

        await next.close();

        return { closed, nextServed: project.ok };
      },
    );

    expect({ reported, seen }).toStrictEqual({
      reported: [],
      seen: { closed: { code: 1009, reason: "" }, nextServed: true },
    });
  });

  it("takes a message of exactly the limit", async () => {
    expect.hasAssertions();

    const { seen } = await withHost(
      { harness: new StandIn(), limits: { message: messageLimit } },
      async (host: RunningHost) => {
        const raw = await openRawClient(host.url);
        const text = requestOfLength(messageLimit);

        raw.send(text);

        const answer = await answers(raw);

        await raw.close();

        return { answer, length: Buffer.byteLength(text) };
      },
    );

    expect(seen).toStrictEqual({ answer: "response", length: messageLimit });
  });
});

describe("a message limit the contract cannot cut to", () => {
  it("takes the contract's smallest limit when given one below it, or a number that is no limit", async () => {
    expect.hasAssertions();

    const tooSmall = [smallestMessageLimit - oneByte, Number.NaN];

    const seen = await Promise.all(
      tooSmall.map(async (message) => {
        const { seen: answered } = await withHost(
          { harness: new StandIn(), limits: { message } },
          async (host: RunningHost) => {
            const [atTheSmallest, aboveIt] = [
              await openRawClient(host.url),
              await openRawClient(host.url),
            ];

            atTheSmallest.send(requestOfLength(smallestMessageLimit));
            aboveIt.send(requestOfLength(smallestMessageLimit + oneByte));

            const answer = await answers(atTheSmallest);
            const closed = await within(manyIntervals, aboveIt.closed, "still open");

            await atTheSmallest.close();

            return { answer, closed };
          },
        );

        return answered;
      }),
    );

    expect(seen).toStrictEqual(
      tooSmall.map(() => ({ answer: "response", closed: { code: 1009, reason: "" } })),
    );
  });
});

describe("the heartbeat", () => {
  it("cuts off a Client that answers no ping, after two pings in a row", async () => {
    expect.hasAssertions();

    const { seen } = await withSilentClient(async (silent) => {
      const closed = await within(manyIntervals, silent.closed, "still open");

      return closed;
    });

    expect(seen).toStrictEqual({ code: 1006, reason: "" });
  });

  it("keeps a Client that answers its pings", async () => {
    expect.hasAssertions();

    const { seen } = await withHost(
      { harness: new StandIn(), limits: { heartbeat } },
      async (host: RunningHost) => {
        const raw = await openRawClient(host.url);

        await sleep(manyIntervals);

        const answer = await answers(raw);

        await raw.close();

        return answer;
      },
    );

    expect(seen).toBe("response");
  });
});

describe("a tick of the heartbeat that comes late", () => {
  it("charges no missed ping, so that a Mac that slept does not cut its Clients off", async () => {
    expect.hasAssertions();

    const { seen } = await withSilentClient(async (silent) => {
      await sleepLikeAMac(holds);

      const closed = await within(none, silent.closed, "still open");

      return closed;
    });

    expect(seen).toBe("still open");
  });
});
