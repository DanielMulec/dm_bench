import { codeOf, viewWhen } from "./steps.ts";
import { describe, expect, it } from "vitest";
import { failuresOf, showing, statusesOf } from "./views.ts";
import type { Happening } from "@dm-bench/host";
import { withTurn } from "./with-host.ts";
import { z } from "zod";

/* A Harness that asks again with the id of a permission request that is still open. The Host
   fails closed: no allow follows, in that turn, the deny it gave for the id. The Harness gets one deny for that id,
   the open request ends as denied, a failure item says that the Harness asked twice with one id,
   and an answer that comes later for the request gets what any answer for an ended request gets. */

// What a Harness module that breaks the seam's types reports: a permission request without a toolName.
const passedOff = z.custom<Happening>();

const asks = {
  "a permission request it can read": (): Happening => ({
    askId: "ask-1",
    input: { command: "ls" },
    toolName: "Bash",
    type: "asked",
  }),
  "a permission request it cannot read": (): Happening =>
    passedOff.parse({ askId: "ask-1", input: {}, type: "asked" }),
};

const twice =
  "The Harness asked twice with the id ask-1 while its first request was open; the Host denied both.";

describe.each(Object.entries(asks))(
  "an ask with the id of an open request, as %s",
  (_name, again) => {
    it("ends the open request as denied, and the Client's later allow is not passed on", async () => {
      expect.hasAssertions();

      const { seen } = await withTurn(async ({ client, sessionId, standIn }) => {
        const process = standIn.last(sessionId);

        process.ask("Write", { path: "a.txt" });
        await viewWhen(client, sessionId, showing("waitingForAnswer"));
        process.report(again());

        const view = await viewWhen(client, sessionId, showing("running"));

        const allowed = await client.request("answerPermission", {
          answer: { decision: "allow" },
          requestId: "request-1",
          sessionId,
        });

        await client.settle();
        await client.close();

        return {
          allowed: codeOf(allowed),
          answers: [...process.answers],
          asked: failuresOf(view).includes(twice),
          statuses: statusesOf(view),
        };
      });

      expect(seen).toStrictEqual({
        allowed: "requestNotOpen",
        answers: [{ askId: "ask-1", decision: "deny" }],
        asked: true,
        statuses: ["denied"],
      });
    });
  },
);
