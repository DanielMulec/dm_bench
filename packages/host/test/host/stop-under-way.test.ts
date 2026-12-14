import type { RequestResult, TestClient } from "#test/test-client/test-client.ts";
import { codeOf, valueOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing } from "./views.ts";
import type { InASession } from "./with-host.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";
import { notConfirmed } from "./scenes.ts";
import { withTurn } from "./with-host.ts";

/* While a stop is under way, the interrupt of a turn (stopping) or the close of a process
   (closing): a second stopTurn joins it and gets the same answer when it ends, not before; a
   prompt is refused; and a Client that attaches is served the Session as it is. */

const atOnce = 0;

// Limits long enough that no stop of these tests reaches its limit.
const patient = {
  behaviour: { onClose: "never", onInterrupt: "nothing" },
  limits: { process: 4000, turnStop: 4000 },
} as const;

interface Joined {
  // A Client that attached during the stop: how its attach ended, and the state it was shown.
  readonly attached: string;
  // The second stopTurn, once all that was sent before has come, and when the stop ended.
  readonly meanwhile: RequestResult<"stopTurn"> | "open";
  readonly outcomes: readonly RequestResult<"stopTurn">[];
  readonly prompted: string;
}

// While the stop is under way, a second stopTurn, a prompt and an attach of a new Client come.
const duringTheStop = async ({
  client,
  host,
  sessionId,
}: InASession): Promise<{
  readonly attached: string;
  readonly late: TestClient;
  readonly prompted: string;
  readonly second: Promise<RequestResult<"stopTurn">>;
}> => {
  const second = client.request("stopTurn", { sessionId });
  const prompted = await client.request("sendPrompt", { prompt: hello, sessionId });
  const late = await connectTestClient(host.url);
  const attached = await late.attach(sessionId);
  const shown = valueOf(late.view(sessionId)).state;

  return { attached: `${codeOf(attached)} ${shown}`, late, prompted: codeOf(prompted), second };
};

/* A first stopTurn is sent and the Session shows `state`; then come a second stopTurn, a prompt
   and an attach; then `end` ends the stop. */
const whileUnderWay = async (
  session: InASession,
  state: "closing" | "stopping",
  end: () => void,
): Promise<Joined> => {
  const { client, sessionId } = session;

  const first = client.request("stopTurn", { sessionId });

  await viewWhen(client, sessionId, showing(state));

  const { attached, late, prompted, second } = await duringTheStop(session);
  const meanwhile = await within(atOnce, second, "open" as const);

  end();

  const outcomes = [await first, await second];

  await Promise.all([late.close(), client.close()]);

  return { attached, meanwhile, outcomes, prompted };
};

const bothOk = [
  { ok: true, value: {} },
  { ok: true, value: {} },
];

describe("a second stopTurn while a turn is being stopped", () => {
  it("joins the stop and is answered when the turn ends, not before; a prompt is refused and an attach served", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const joined = await whileUnderWay(session, "stopping", () => {
        session.standIn.last(session.sessionId).endTurn();
      });

      return joined;
    }, patient);

    expect(seen).toStrictEqual({
      attached: "ok stopping",
      meanwhile: "open",
      outcomes: bothOk,
      prompted: "sessionBusy",
    });
  });
});

describe("a second stopTurn while a process is being closed", () => {
  it("joins the stop and is answered when the process ends, not before; a prompt is refused and an attach served", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        await notConfirmed(session);

        const joined = await whileUnderWay(session, "closing", () => {
          session.standIn.last(session.sessionId).end();
        });

        // The second stopTurn asks for no second close, which would start the limit anew.
        return { ...joined, closes: session.standIn.last(session.sessionId).closes };
      },
      { ...patient, limits: { process: 4000, turnStop: 300 } },
    );

    expect(seen).toStrictEqual({
      attached: "ok closing",
      closes: 1,
      meanwhile: "open",
      outcomes: bothOk,
      prompted: "sessionBusy",
    });
  });
});
