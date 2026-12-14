import type { RequestResult, TestClient } from "#test/test-client/test-client.ts";
import { attachedClient, codeOf, startSession, valueOf, viewWhen, within } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, hello, showing } from "./views.ts";
import { notConfirmed, stopping } from "./scenes.ts";
import { withHost, withSession, withTurn } from "./with-host.ts";
import type { RunningHost } from "@dm-bench/host";
import type { SessionView } from "@dm-bench/contract";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";

/* A stop of a turn, and the four outcomes of a stop (ADR 0012): a turn interrupted and the Session ready;
   a process closing; a process confirmed ended; a stop that failed or whose limit passed, which
   is never reported as a stop that worked. */

const lastIndex = -1;

const none = 0;

// The last item of a view, which after a stop that failed is its failure item.
const lastItem = (view: SessionView): string => {
  const item = view.items.at(lastIndex);

  return item?.type === "failure" ? item.message : (item?.type ?? "none");
};

describe("stopTurn while a turn runs", () => {
  it("interrupts the turn, shows stopping, and answers ok when the turn has ended", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        const { client, sessionId, standIn } = session;

        const { answer: stop } = await stopping(session);

        const { interrupts } = standIn.last(sessionId);

        standIn.last(sessionId).endTurn();

        const stopped = await stop;
        const view = await viewWhen(client, sessionId, showing("ready"));

        await client.close();

        return { closes: standIn.last(sessionId).closes, interrupts, state: view.state, stopped };
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      closes: 0,
      interrupts: 1,
      state: "ready",
      stopped: { ok: true, value: {} },
    });
  });

  it("with no turn running succeeds at once and changes nothing", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      const stopped = await client.request("stopTurn", { sessionId });

      await client.close();

      return { processes: standIn.processes.length, stopped };
    });

    expect(seen).toStrictEqual({ processes: 0, stopped: { ok: true, value: {} } });
  });
});

describe("a stop that is not confirmed", () => {
  it("answers stopNotConfirmed when the turn has not ended within the limit, and keeps the process", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        const { client, sessionId, standIn } = session;

        const { stopped, view } = await notConfirmed(session);

        await client.close();

        return {
          closes: standIn.last(sessionId).closes,
          failure: lastItem(view),
          stopped: codeOf(stopped),
        };
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      closes: 0,
      failure:
        "The Harness did not confirm the stop within 0.3 s. It may still be working; a second stop asks the Harness to close its process.",
      stopped: "stopNotConfirmed",
    });
  });

  it("answers stopNotConfirmed at once when the interrupt fails, with the Harness's reason", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, standIn } = session;

      standIn.failNext("interrupt", "result");

      const { stopped, view } = await notConfirmed(session);

      await client.close();

      return { failure: lastItem(view), stopped };
    });

    const reason = "The Harness did not take the stop: injected failure 1 (interrupt, result)";

    expect(seen).toStrictEqual({
      failure: reason,
      stopped: { failure: { code: "stopNotConfirmed", message: reason }, ok: false },
    });
  });
});

describe("a Session whose stop is not confirmed", () => {
  it("is freed by a late end of the turn", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async ({ client, sessionId, standIn }) => {
        await client.request("stopTurn", { sessionId });
        await viewWhen(client, sessionId, showing("stopNotConfirmed"));
        standIn.last(sessionId).endTurn();

        const view = await viewWhen(client, sessionId, showing("ready"));
        const next = await client.request("sendPrompt", { prompt: hello, sessionId });

        await client.close();

        return { next: codeOf(next), state: view.state };
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({ next: "ok", state: "ready" });
  });
});

describe("a second stopTurn after a stop that is not confirmed", () => {
  it("closes the process: closing, then confirmed ended without a further failure item, and the stopTurn answers ok", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async ({ client, sessionId, standIn }) => {
        await client.request("stopTurn", { sessionId });

        const second = client.request("stopTurn", { sessionId });

        await viewWhen(client, sessionId, showing("closing"));
        standIn.last(sessionId).end();

        const stopped = await second;
        const view = await viewWhen(client, sessionId, showing("ready"));

        await client.close();

        return {
          closes: standIn.last(sessionId).closes,
          failures: failuresOf(view).length,
          stopped,
          view: view.state,
        };
      },
      { behaviour: { onClose: "never", onInterrupt: "nothing" } },
    );

    // The one failure item is the first stop's, which was not confirmed.
    expect(seen).toStrictEqual({
      closes: 1,
      failures: 1,
      stopped: { ok: true, value: {} },
      view: "ready",
    });
  });

  it("answers stopNotConfirmed when the process is not confirmed ended within the limit", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async (session) => {
        const { client, sessionId } = session;

        await client.request("stopTurn", { sessionId });

        const { stopped, view } = await notConfirmed(session);

        await client.close();

        return { failure: lastItem(view), stopped: codeOf(stopped) };
      },
      { behaviour: { onClose: "never", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      failure:
        "The Harness did not confirm within 0.3 s that its process ended. It may still be running.",
      stopped: "stopNotConfirmed",
    });
  });
});

describe("a second stopTurn while the first waits", () => {
  it("joins the stop: both get the same outcome", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async ({ client, sessionId, standIn }) => {
        const first = client.request("stopTurn", { sessionId });
        const second = client.request("stopTurn", { sessionId });

        await viewWhen(client, sessionId, showing("stopping"));
        standIn.last(sessionId).endTurn();

        const outcomes = [await first, await second];

        await client.close();

        return { interrupts: standIn.last(sessionId).interrupts, outcomes };
      },
      { behaviour: { onClose: "end", onInterrupt: "nothing" } },
    );

    expect(seen).toStrictEqual({
      interrupts: 1,
      outcomes: [
        { ok: true, value: {} },
        { ok: true, value: {} },
      ],
    });
  });
});

// Long enough that no stop of this test reaches its limit.
const patientLimits = { turnStop: 4000 };

type StopResult = RequestResult<"stopTurn">;

// One connection attached to two Sessions, with a turn running in each and a stopTurn open in each.
interface TwoStops {
  readonly client: TestClient;
  readonly first: Readonly<Promise<StopResult>>;
  readonly one: string;
  readonly second: Readonly<Promise<StopResult>>;
  readonly two: string;
}

const twoStopsOpen = async (url: string): Promise<TwoStops> => {
  const { client, sessionId: one } = await attachedClient(url);
  const two = await startSession(client);

  valueOf(await client.attach(two));
  await client.request("sendPrompt", { prompt: hello, sessionId: one });
  await client.request("sendPrompt", { prompt: hello, sessionId: two });

  const first = client.request("stopTurn", { sessionId: one });
  const second = client.request("stopTurn", { sessionId: two });

  await viewWhen(client, two, showing("stopping"));

  return { client, first, one, second, two };
};

// Whether the first stop is still open, and the state of its Session, once all that was sent has come.
const firstMeanwhile = async ({
  client,
  first,
  one,
}: TwoStops): Promise<{ readonly first: StopResult | "open"; readonly state: string }> => {
  await client.settle();

  return {
    first: await within(none, first, "open" as const),
    state: valueOf(client.view(one)).state,
  };
};

describe("two Sessions on one connection, each with a stop open", () => {
  it("answer each stop when its own turn ends, and a failed attach between them with its own response", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    standIn.behave({ onClose: "end", onInterrupt: "nothing" });

    const { seen } = await withHost(
      { harness: standIn, limits: patientLimits },
      async (host: RunningHost) => {
        const stops = await twoStopsOpen(host.url);

        standIn.last(stops.two).endTurn();

        const between = {
          attach: codeOf(await stops.client.attach("session-none")),
          second: await stops.second,
        };

        const meanwhile = await firstMeanwhile(stops);

        standIn.last(stops.one).endTurn();

        const first = await stops.first;

        await stops.client.close();

        return { between, first, meanwhile };
      },
    );

    expect(seen).toStrictEqual({
      between: { attach: "unknownSession", second: { ok: true, value: {} } },
      first: { ok: true, value: {} },
      meanwhile: { first: "open", state: "stopping" },
    });
  });
});
