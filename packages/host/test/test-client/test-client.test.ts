import type { RequestResult, TestClient } from "./test-client.ts";
import { describe, expect, it } from "vitest";
import type { Script } from "./scripted-peer.ts";
import { talkTo } from "./talk-to.ts";

// The fields of a response besides its id and its kind, as a test writes them, valid or not.
interface Answer {
  readonly failure?: { readonly code: string; readonly message: string };
  readonly ok: boolean;
  readonly value?: Readonly<Record<string, number | string>>;
}

const answerWith =
  (answer: Answer): Script =>
  (message) => [JSON.stringify({ ...answer, id: message.id, kind: "response" })];

const silence: Script = () => [];

const startSession = async (client: TestClient): Promise<RequestResult<"startSession">> => {
  const result = await client.request("startSession", { projectId: "project-1" });

  return result;
};

const sessionOneTwice: Script = (message) => {
  const response = JSON.stringify({
    id: message.id,
    kind: "response",
    ok: true,
    value: { sessionId: "session-1" },
  });

  return [response, response];
};

describe("a request and its response", () => {
  it("resolve a request with the value of the response that carries its id", async () => {
    expect.hasAssertions();

    const result = await talkTo(
      answerWith({ ok: true, value: { sessionId: "session-1" } }),
      startSession,
    );

    expect(result).toStrictEqual({ ok: true, value: { sessionId: "session-1" } });
  });

  it("resolve a request with the typed failure its response carries", async () => {
    expect.hasAssertions();

    const failure = { code: "unknownProject", message: "There is no Project project-1." };

    const result = await talkTo(answerWith({ failure, ok: false }), startSession);

    expect(result).toStrictEqual({ failure, ok: false });
  });
});

describe("refusals on the Host's side", () => {
  it("refuse a request that its method does not accept, and answer it by its id", async () => {
    expect.hasAssertions();

    const [answer, received] = await talkTo(silence, async (client, peer) => {
      const response = await client.sendText(
        JSON.stringify({ id: "wrong-1", kind: "request", method: "startSession", params: {} }),
      );

      return [response, peer.received()] as const;
    });

    expect(answer).toMatchObject({
      failure: { code: "invalidMessage" },
      id: "wrong-1",
      kind: "response",
      ok: false,
    });
    expect(received).toMatchObject([{ ok: false, refusal: { id: "wrong-1" } }]);
  });
});

describe("refusals of a binary frame", () => {
  it("refuse on the Host's side a frame that is not text, and answer it without an id", async () => {
    expect.hasAssertions();

    const answer = await talkTo(silence, async (client) => {
      const response = await client.sendBinary('{"id":"c1","kind":"attach","sessionId":"s1"}');

      return response;
    });

    expect(answer).toStrictEqual({
      failure: { code: "invalidMessage", message: "A frame must be text." },
      kind: "response",
      ok: false,
    });
  });

  it("refuse on the Client's side a frame that is not text, and fail the test at its close", async () => {
    expect.hasAssertions();

    const refusals = await talkTo(silence, async (client, peer) => {
      await peer.sendBinary(
        '{"kind":"event","sessionId":"s1","sequence":1,"event":{"type":"stateChanged","state":"ready"}}',
      );

      await expect(client.close()).rejects.toThrow("binary frame");

      return client.takeRefusals();
    });

    expect(refusals).toStrictEqual([
      { reason: "A frame must be text; the Host sent a binary frame.", text: "" },
    ]);
  });
});

describe("refusals on the Client's side", () => {
  it("end only the request whose response does not fit its method", async () => {
    expect.hasAssertions();

    const result = await talkTo(answerWith({ ok: true, value: { sessionId: 7 } }), startSession);

    expect(result).toMatchObject({ failure: { code: "invalidMessage" }, ok: false });
  });

  it("end only the request whose response is refused but whose id can be read", async () => {
    expect.hasAssertions();

    const result = await talkTo(answerWith({ ok: true }), startSession);

    expect(result).toMatchObject({ failure: { code: "invalidMessage" }, ok: false });
  });

  it("fail every waiting call on a frame that is not JSON, until the test takes it", async () => {
    expect.hasAssertions();

    const refusals = await talkTo(silence, async (client, peer) => {
      await peer.send("this is not JSON");

      await expect(startSession(client)).rejects.toThrow("The frame is not JSON.");
      await expect(client.close()).rejects.toThrow("this is not JSON");

      return client.takeRefusals();
    });

    expect(refusals).toStrictEqual([
      { reason: "The frame is not JSON.", text: "this is not JSON" },
    ]);
  });
});

describe("messages that no call owns", () => {
  it("fail the test at its close on a second response with the same id", async () => {
    expect.hasAssertions();

    const refusals = await talkTo(sessionOneTwice, async (client) => {
      await startSession(client);

      await expect(client.close()).rejects.toThrow("No call waits for a response with the id");

      return client.takeRefusals();
    });

    expect(
      refusals.map(({ reason }) => reason.startsWith("No call waits for a response")),
    ).toStrictEqual([true]);
  });

  it("fail the test at its close on a response without an id that answers no text", async () => {
    expect.hasAssertions();

    const response = JSON.stringify({
      failure: { code: "invalidMessage", message: "Unreadable." },
      kind: "response",
      ok: false,
    });

    const refusals = await talkTo(silence, async (client, peer) => {
      await peer.send(response);

      await expect(client.close()).rejects.toThrow('No call waits for a response with the id ""');

      return client.takeRefusals();
    });

    expect(refusals).toStrictEqual([
      { reason: 'No call waits for a response with the id "".', text: response },
    ]);
  });
});
