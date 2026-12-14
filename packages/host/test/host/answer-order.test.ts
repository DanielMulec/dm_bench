import { describe, expect, it } from "vitest";
import { hello, showing } from "./views.ts";
import { viewWhen } from "./steps.ts";
import { withSession } from "./with-host.ts";

/* The Host answers a request before it sends the change of state that the request's step made,
   so that a Client that reads its view when the answer comes sees the state in which the Session
   took the request. The stress test holds every answer's code against that state. */

describe("the answer to a request about a Session", () => {
  it("comes before the change of state its step made: a prompt is answered while the Session still shows ready", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId }) => {
      const prompted = await client.requestSeeing(
        "sendPrompt",
        { prompt: hello, sessionId },
        sessionId,
      );

      const after = await viewWhen(client, sessionId, showing("running"));

      await client.close();

      return { after: after.state, prompted };
    });

    expect(seen).toStrictEqual({
      after: "running",
      prompted: { result: { ok: true, value: {} }, state: "ready" },
    });
  });

  it("to a stopTurn that waits comes when its stop ends, while the Session still shows the stop", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(
      async ({ client, sessionId, standIn }) => {
        await client.request("sendPrompt", { prompt: hello, sessionId });

        const stopped = client.requestSeeing("stopTurn", { sessionId }, sessionId);

        await viewWhen(client, sessionId, showing("stopping"));
        standIn.last(sessionId).endTurn();

        const answered = await stopped;

        await client.close();

        return answered;
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({ result: { ok: true, value: {} }, state: "stopping" });
  });
});
