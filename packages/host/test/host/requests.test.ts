import { describe, expect, it } from "vitest";
import { valueOf, viewWhen } from "./steps.ts";
import type { SessionView } from "@dm-bench/contract";
import type { TestClient } from "#test/test-client/test-client.ts";
import { statusesOf } from "./views.ts";
import { withTurn } from "./with-host.ts";

/* What becomes of a permission request within its turn: answered, denied, or withdrawn by the
   Harness; and a turn with two of them open. */

const isRunning = (view: SessionView): boolean => view.state === "running";

const waitingFor =
  (requests: number) =>
  (view: SessionView): boolean =>
    view.state === "waitingForAnswer" &&
    view.items.filter(({ type }) => type === "permissionRequest").length === requests;

const one = 1;

const two = 2;

// Allows a request, and gives the state the Session shows once everything the Host sent has come.
const allowAndLook = async (
  client: TestClient,
  sessionId: string,
  requestId: string,
): Promise<string> => {
  await client.request("answerPermission", { answer: { decision: "allow" }, requestId, sessionId });
  await client.settle();

  return valueOf(client.view(sessionId)).state;
};

describe("a permission request of a running turn", () => {
  it("that the Client denies is passed on as a deny and shows denied", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).ask("Bash", { command: "rm -rf /" });
      await viewWhen(client, sessionId, waitingFor(one));

      const denied = await client.request("answerPermission", {
        answer: { decision: "deny" },
        requestId: "request-1",
        sessionId,
      });

      const view = await viewWhen(client, sessionId, isRunning);

      await client.close();

      return { answers: [...standIn.last(sessionId).answers], denied, statuses: statusesOf(view) };
    });

    expect(seen).toStrictEqual({
      answers: [{ askId: "ask-1", decision: "deny" }],
      denied: { ok: true, value: {} },
      statuses: ["denied"],
    });
  });

  it("that the Harness withdraws shows withdrawn, and the turn runs again", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      const askId = standIn.last(sessionId).ask("Write");

      await viewWhen(client, sessionId, waitingFor(one));
      standIn.last(sessionId).withdraw(askId);

      const view = await viewWhen(client, sessionId, isRunning);

      await client.close();

      return { answers: [...standIn.last(sessionId).answers], statuses: statusesOf(view) };
    });

    expect(seen).toStrictEqual({ answers: [], statuses: ["withdrawn"] });
  });
});

describe("two permission requests of one turn", () => {
  it("keep the Session waiting until both are answered", async () => {
    expect.hasAssertions();

    const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
      standIn.last(sessionId).ask("Write");
      standIn.last(sessionId).ask("Bash");
      await viewWhen(client, sessionId, waitingFor(two));

      const between = await allowAndLook(client, sessionId, "request-1");

      await allowAndLook(client, sessionId, "request-2");

      const view = await viewWhen(client, sessionId, isRunning);

      await client.close();

      return { between, statuses: statusesOf(view) };
    });

    expect(seen).toStrictEqual({ between: "waitingForAnswer", statuses: ["allowed", "allowed"] });
  });
});
