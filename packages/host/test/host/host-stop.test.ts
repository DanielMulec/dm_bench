import type { RunningHost, StopReport } from "@dm-bench/host";
import { attachedClient, codeOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing } from "./views.ts";
import { testLimits, withHost } from "./with-host.ts";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import { connect } from "node:net";
import { hangingWebSocket } from "./knock.ts";
import { once } from "node:events";
import { z } from "zod";

/* The Host's stop: it refuses what is new first, then closes every Session's process, then its
   connections, then waits for its work, each within a limit, and reports what it could not
   confirm. */

const errorSchema = z.object({ code: z.string() });

const isRunning = showing("running");

// The longest a stop may take with the test limits, and a margin for a loaded Mac.
const margin = 500;

const stopLimit = testLimits.process + testLimits.connections + testLimits.work + margin;

// A Session with a turn running, and the Client attached to it.
const runningSession = async (
  host: RunningHost,
): Promise<Awaited<ReturnType<typeof attachedClient>>> => {
  const attached = await attachedClient(host.url);

  await attached.client.request("sendPrompt", { prompt: hello, sessionId: attached.sessionId });
  await viewWhen(attached.client, attached.sessionId, isRunning);

  return attached;
};

describe("the Host's stop, for its Sessions", () => {
  it("closes every process and reports the Sessions whose process ended", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    const { seen, stopped } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { sessionId } = await runningSession(host);

      return sessionId;
    });

    expect({ closes: standIn.last(seen).closes, sessions: stopped.sessions }).toStrictEqual({
      closes: 1,
      sessions: { ended: [seen], notConfirmed: [] },
    });
  });

  it("names a process not confirmed ended within its limit, and still ends in time", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.behave({ onClose: "never", onInterrupt: "nothing" });

    const { seen, stopped } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { sessionId } = await runningSession(host);

      return sessionId;
    });

    expect({ inTime: stopped.took < stopLimit, sessions: stopped.sessions }).toStrictEqual({
      inTime: true,
      sessions: {
        ended: [],
        notConfirmed: [
          {
            reason:
              "The Harness did not confirm within 0.3 s that its process ended. It may still be running.",
            sessionId: seen,
          },
        ],
      },
    });
  });
});

// What the system answers a TCP connection to this port: accepted, or the error's code.
const tcpAnswer = async (port: number): Promise<string> => {
  const socket = connect(port, "127.0.0.1");

  try {
    await once(socket, "connect");
    socket.destroy();

    return "accepted";
  } catch (error) {
    return errorSchema.safeParse(error).data?.code ?? "unknown";
  }
};

describe("the Host's stop, for its Clients", () => {
  it("answers a request and an attach that come while it stops with hostStopping", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.behave({ onClose: "never", onInterrupt: "nothing" });

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const { client, sessionId } = await runningSession(host);
      const report = host.stop();
      const request = await client.request("addProject", { path: "/tmp/late" });
      const attach = await client.attach(sessionId);

      await report;

      return { attach: codeOf(attach), request: codeOf(request) };
    });

    expect(seen).toStrictEqual({ attach: "hostStopping", request: "hostStopping" });
  });

  it("cuts off a Client that does not answer its close, after the connection limit", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withHost(
      { harness: new StandIn() },
      async (host: RunningHost) => {
        const end = await hangingWebSocket(host.url);
        const report = await host.stop();

        end();

        return report;
      },
    );

    expect({ connections: seen.connections, unsettled: stopped.unsettled }).toStrictEqual({
      connections: { closed: 0, cutOff: 1 },
      unsettled: [],
    });
  });

  it("refuses a new connection once it has stopped, and gives a call during the stop and one after it the same report", async () => {
    expect.hasAssertions();

    const { seen, stopped } = await withHost(
      { harness: new StandIn() },
      async (host: RunningHost) => {
        const [report, during] = await Promise.all([host.stop(), host.stop()]);
        const refused = await tcpAnswer(host.port);

        return { during, refused, report };
      },
    );

    expect({ during: seen.during, refused: seen.refused, same: seen.report }).toStrictEqual({
      during: seen.report,
      refused: "ECONNREFUSED",
      same: stopped satisfies StopReport,
    });
  });
});
