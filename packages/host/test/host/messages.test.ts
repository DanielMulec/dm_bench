import { describe, expect, it } from "vitest";
import { readHostMessage, writeRequest } from "@dm-bench/contract";
import type { RawClient } from "./raw-client.ts";
import type { TestClient } from "#test/test-client/test-client.ts";
import { codeOf } from "./steps.ts";
import { openRawClient } from "./raw-client.ts";
import { withSession } from "./with-host.ts";

/* Messages the Host refuses on a connection it let in: the connection stays open, and the
   refusal says why. */

const stopTurnWithId = (id: string, sessionId: string): string =>
  writeRequest({ id, kind: "request", method: "stopTurn", params: { sessionId } });

// Whether the connection still serves after a refusal: the answer to a request on it.
const stillServes = async (client: TestClient): Promise<string> => {
  const after = await client.request("addProject", { path: "/tmp/after" });

  await client.close();

  return codeOf(after);
};

describe("a message the Host refuses", () => {
  it("in a binary frame is refused as invalidMessage, and the connection stays open", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client }) => {
      const refused = await client.sendBinary(
        writeRequest({ id: "b", kind: "request", method: "addProject", params: { path: "/b" } }),
      );

      return { after: await stillServes(client), refused: codeOf(refused) };
    });

    expect(seen).toStrictEqual({ after: "ok", refused: "invalidMessage" });
  });

  it("that is not JSON is refused as invalidMessage, and the connection stays open", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client }) => {
      const refused = await client.sendText("not json");

      return { after: await stillServes(client), refused: codeOf(refused) };
    });

    expect(seen).toStrictEqual({ after: "ok", refused: "invalidMessage" });
  });
});

/* A frame sent while a stopTurn with the id "held" waits for its turn to end: the same request
   again, or an invalid message with that id. */
const secondFrames = [
  {
    frame: "the same request",
    text: (sessionId: string): string => stopTurnWithId("held", sessionId),
  },
  {
    frame: "an invalid message",
    text: (): string => JSON.stringify({ id: "held", kind: "request", method: "noSuchMethod" }),
  },
] as const;

/* Sends a request with another id and closes: its answer comes after any frame that the held id
   could still get, so that the frame read here shows that no third frame came. */
const afterABarrier = async (
  raw: Readonly<RawClient>,
  sessionId: string,
): Promise<ReturnType<typeof readHostMessage>> => {
  raw.send(stopTurnWithId("barrier", sessionId));

  const after = readHostMessage(await raw.next());

  await raw.close();

  return after;
};

describe("a frame that carries the id of a request still open on its connection", () => {
  it.each(secondFrames)(
    "($frame) gets a response without an id, and the open request its one response with that id",
    async ({ text }) => {
      expect.hasAssertions();

      const { seen } = await withSession(
        async ({ client, host, sessionId, standIn }) => {
          await client.request("sendPrompt", { prompt: [{ text: "Hi", type: "text" }], sessionId });
          await client.close();

          const raw = await openRawClient(host.url);

          raw.send(stopTurnWithId("held", sessionId));
          raw.send(text(sessionId));

          const refusal = await raw.next();

          standIn.last(sessionId).endTurn();

          const answer = await raw.next();

          const after = await afterABarrier(raw, sessionId);

          return {
            after,
            answer: readHostMessage(answer),
            refusal: readHostMessage(refusal),
          };
        },
        { behaviour: { onClose: "end", onInterrupt: "nothing" } },
      );

      expect(seen).toStrictEqual({
        after: { ok: true, value: { id: "barrier", kind: "response", ok: true, value: {} } },
        answer: { ok: true, value: { id: "held", kind: "response", ok: true, value: {} } },
        refusal: {
          ok: true,
          value: {
            failure: {
              code: "invalidMessage",
              message: "The id held belongs to a request still open on this connection.",
            },
            kind: "response",
            ok: false,
          },
        },
      });
    },
  );
});

describe("startSession in a Project that does not exist", () => {
  it("is refused with unknownProject", async () => {
    expect.hasAssertions();

    const { seen } = await withSession(async ({ client }) => {
      const started = await client.request("startSession", { projectId: "project-none" });

      await client.close();

      return started;
    });

    expect(seen).toStrictEqual({
      failure: { code: "unknownProject", message: "There is no Project project-none." },
      ok: false,
    });
  });
});
