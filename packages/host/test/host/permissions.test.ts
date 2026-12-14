import { askedFor, turnEnded } from "./scenes.ts";
import { attachedClient, codeOf, valueOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { hello, showing, statusesOf } from "./views.ts";
import { withHost, withSession, withTurn } from "./with-host.ts";
import type { Item } from "@dm-bench/contract";
import type { RunningHost } from "@dm-bench/host";
import { StandIn } from "#test/stand-ins/stand-in-harness.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { connectTestClient } from "#test/test-client/test-client.ts";

/* The permission requests of a turn, each sentence of the acceptance criterion as a test: a
   request belongs to the Session and to the turn that runs when it arrives. */

const again = [{ text: "Again", type: "text" }] as const;

// The index of the item after a turn's prompt.
const afterPrompt = 1;

// The permission request item of a Session's first turn, after its prompt, in this status.
const requestItem = (status: "allowed" | "denied" | "open" | "withdrawn"): Item => ({
  input: { file_path: "/tmp/a" },
  itemId: "item-1",
  position: 1,
  requestId: "request-1",
  status,
  toolName: "Write",
  type: "permissionRequest",
});

// Waits until the turn has ended, and starts the next one.
const startTheNextTurn = async (client: TestClient, sessionId: string): Promise<void> => {
  await viewWhen(client, sessionId, showing("ready"));
  await client.request("sendPrompt", { prompt: again, sessionId });
};

// A Client starts a turn whose Harness asks for a permission, sees the request, and leaves.
const askThenLeave = async (
  host: RunningHost,
  ask: (sessionId: string) => string,
): Promise<{ readonly sessionId: string }> => {
  const { client, sessionId } = await attachedClient(host.url);

  await client.request("sendPrompt", { prompt: hello, sessionId });
  ask(sessionId);
  await viewWhen(client, sessionId, showing("waitingForAnswer"));
  await client.close();

  return { sessionId };
};

describe("an unanswered permission request", () => {
  it("survives a Client that detaches and reattaches, and can be answered then", async () => {
    expect.hasAssertions();

    const standIn = new StandIn();

    const { seen } = await withHost({ harness: standIn }, async (host: RunningHost) => {
      const first = await askThenLeave(host, (sessionId) =>
        standIn.last(sessionId).ask("Write", { file_path: "/tmp/a" }),
      );

      const second = await connectTestClient(host.url);
      const reattached = valueOf(await second.attach(first.sessionId));

      const answered = await second.request("answerPermission", {
        answer: { decision: "allow" },
        requestId: "request-1",
        sessionId: first.sessionId,
      });

      const view = await viewWhen(second, first.sessionId, showing("running"));

      await second.close();

      return {
        answered,
        answers: [...standIn.last(first.sessionId).answers],
        reattached: { item: reattached.items.at(afterPrompt), state: reattached.state },
        view: { item: view.items.at(afterPrompt), state: view.state },
      };
    });

    expect(seen).toStrictEqual({
      answered: { ok: true, value: {} },
      answers: [{ askId: "ask-1", decision: "allow" }],
      reattached: { item: requestItem("open"), state: "waitingForAnswer" },
      view: { item: requestItem("allowed"), state: "running" },
    });
  });
});

describe("a request that arrives when no turn runs", () => {
  it("is refused at once: the Harness gets a deny, and nothing is shown", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await turnEnded(session);
      standIn.last(sessionId).ask("Write");

      // A second turn's prompt shows whether anything came between.
      await client.request("sendPrompt", { prompt: again, sessionId });

      const view = await viewWhen(client, sessionId, showing("running"));

      await client.close();

      return {
        answers: [...standIn.last(sessionId).answers],
        types: view.items.map(({ type }) => type),
      };
    });

    expect(seen).toStrictEqual({
      answers: [{ askId: "ask-1", decision: "deny" }],
      types: ["prompt", "prompt"],
    });
  });
});

describe("a request that arrives after a stop has begun", () => {
  it("is refused at once: the Harness gets a deny, and nothing is shown", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(
      async ({ client, sessionId, standIn }) => {
        const stopped = await client.request("stopTurn", { sessionId });
        const { items } = await viewWhen(client, sessionId, showing("ready"));

        await client.close();

        return {
          answers: [...standIn.last(sessionId).answers],
          stopped,
          types: items.map(({ type }) => type),
        };
      },
      { behaviour: { onClose: "end", onInterrupt: "askThenEndTurn" } },
    );

    expect(seen).toStrictEqual({
      answers: [{ askId: "ask-1", decision: "deny" }],
      stopped: { ok: true, value: {} },
      types: ["prompt"],
    });
  });
});

describe("an answer to a request of an old turn, given after the next turn began", () => {
  it("changes nothing, also while the next turn has a request open: requestNotOpen, nothing reaches the Harness, the old request stays withdrawn and the new one open", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await askedFor(session, { file_path: "/tmp/a" });
      standIn.last(sessionId).endTurn();
      await startTheNextTurn(client, sessionId);
      await askedFor(session, { file_path: "/tmp/b" });

      const late = await client.request("answerPermission", {
        answer: { decision: "allow" },
        requestId: "request-1",
        sessionId,
      });

      await client.settle();

      const view = valueOf(client.view(sessionId));

      await client.close();

      return {
        answers: [...standIn.last(sessionId).answers],
        late: codeOf(late),
        old: view.items.at(afterPrompt),
        state: view.state,
        statuses: statusesOf(view),
      };
    });

    expect(seen).toStrictEqual({
      answers: [],
      late: "requestNotOpen",
      old: requestItem("withdrawn"),
      state: "waitingForAnswer",
      statuses: ["withdrawn", "open"],
    });
  });
});

describe("an answer when no request is open", () => {
  it("never sets a Session running by itself", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client, sessionId, standIn }) => {
      const answered = await client.request("answerPermission", {
        answer: { decision: "allow" },
        requestId: "request-1",
        sessionId,
      });

      const prompted = await client.request("sendPrompt", { prompt: hello, sessionId });

      await client.close();

      return {
        answered: codeOf(answered),
        processes: standIn.processes.length,
        prompted: codeOf(prompted),
      };
    });

    expect(seen).toStrictEqual({ answered: "requestNotOpen", processes: 1, prompted: "ok" });
  });
});

describe("an answer to a request that is not open", () => {
  it("while another waits, leaves the Session waiting", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async (session) => {
      const { client, sessionId, standIn } = session;

      await askedFor(session, { file_path: "/tmp/a" });

      const wrong = await client.request("answerPermission", {
        answer: { decision: "deny" },
        requestId: "request-9",
        sessionId,
      });

      const busy = await client.request("sendPrompt", { prompt: again, sessionId });
      const view = client.view(sessionId);

      await client.close();

      return {
        answers: [...standIn.last(sessionId).answers],
        busy: codeOf(busy),
        state: valueOf(view).state,
        wrong: codeOf(wrong),
      };
    });

    expect(seen).toStrictEqual({
      answers: [],
      busy: "sessionBusy",
      state: "waitingForAnswer",
      wrong: "requestNotOpen",
    });
  });
});
