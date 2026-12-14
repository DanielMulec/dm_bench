import type { MethodName, Reading, Response } from "@dm-bench/contract";
import {
  attach,
  events,
  failedResponse,
  firstPart,
  items,
  lastPart,
  refusalWithoutId,
  requests,
  values,
} from "./examples.ts";
import { describe, expect, it } from "vitest";
import {
  readAttachFailure,
  readClientMessage,
  readHostMessage,
  readResponseValue,
  writeMessage,
  writeRefusal,
} from "@dm-bench/contract";
import { viewAfterParts } from "./follow-through.ts";

const longestId = 100;

// One character more than an id may have.
const tooLong = `${"x".repeat(longestId)}x`;

const methodNames = Object.values(requests).map(({ method }) => method);

// A method's example value as the Client's side reads it from a response.
const readValueOf = <Method extends MethodName>(
  method: Method,
): ReturnType<typeof readResponseValue<Method>> => {
  const response = readHostMessage(
    JSON.stringify({ id: "request-1", kind: "response", ok: true, value: values[method] }),
  );

  return response.ok && response.value.kind === "response"
    ? readResponseValue(method, response.value)
    : { failure: { code: "invalidMessage", message: "The response was refused." }, ok: false };
};

describe("every message of the contract", () => {
  it("is read by the Host's side as it was written: every request, and an attach", () => {
    expect.hasAssertions();

    const sent = [...Object.values(requests), attach];

    expect(sent.map((message) => readClientMessage(JSON.stringify(message)))).toStrictEqual(
      sent.map((value) => ({ ok: true, value })),
    );
  });

  it("is read by the Client's side as it was written: responses, snapshot parts and events", () => {
    expect.hasAssertions();

    const sent = [failedResponse, refusalWithoutId, firstPart, lastPart, ...Object.values(events)];

    expect(sent.map((message) => readHostMessage(writeMessage(message)))).toStrictEqual(
      sent.map((value) => ({ ok: true, value })),
    );
  });

  it("gives each method the value of its response", () => {
    expect.hasAssertions();

    expect(methodNames.map((method) => readValueOf(method))).toStrictEqual(
      methodNames.map((method) => ({ ok: true, value: values[method] })),
    );
  });

  it("carries every state of a Session, the closing of its process among them", () => {
    expect.hasAssertions();

    const states = [
      "ready",
      "running",
      "waitingForAnswer",
      "stopping",
      "closing",
      "stopNotConfirmed",
    ] as const;

    const changes = states.map((state) =>
      writeMessage({ ...events.stateChanged, event: { state, type: "stateChanged" } }),
    );

    expect(changes.map((text) => readHostMessage(text).ok)).toStrictEqual(changes.map(() => true));
  });

  it("joins the portions of the example snapshot into the items it shows", () => {
    expect.hasAssertions();

    expect(viewAfterParts([firstPart, lastPart], [])).toStrictEqual({
      ok: true,
      value: {
        items: [items.prompt, items.text, items.permissionRequest],
        sequence: 7,
        state: "waitingForAnswer",
      },
    });
  });
});

// What a reader made of a text that it should refuse: its failure's code, and the id it kept.
const refusalOf = <Message>(reading: Reading<Message>): readonly [string, string] =>
  reading.ok ? ["accepted", ""] : ["invalidMessage", reading.refusal.id ?? ""];

// The Host's answer to a text it refused, as the Client's side reads it.
const answerTo = (text: string): ReturnType<typeof readHostMessage> => {
  const reading = readClientMessage(text);

  return readHostMessage(reading.ok ? "" : writeRefusal(reading.refusal));
};

// Texts a Client might send that the Host's side refuses, with the id the refusal keeps.
const refusedByTheHost = [
  { id: "", text: "not JSON", why: "a frame that is not JSON" },
  { id: "", text: "[1,2]", why: "JSON that is not an object" },
  { id: "c1", text: '{"id":"c1","kind":"detach","sessionId":"session-1"}', why: "an unknown kind" },
  {
    id: "c2",
    text: '{"id":"c2","kind":"request","method":"deleteSession","params":{}}',
    why: "an unknown method",
  },
  {
    id: "c3",
    text: '{"id":"c3","kind":"request","method":"startSession","params":{}}',
    why: "a missing field",
  },
  {
    id: "c4",
    text: '{"id":"c4","kind":"request","method":"stopTurn","params":{"sessionId":"s1","force":true}}',
    why: "a field the contract does not know",
  },
  {
    id: "c5",
    text: '{"id":"c5","kind":"request","method":"sendPrompt","params":{"sessionId":"s1","prompt":[]}}',
    why: "a prompt without a content block",
  },
  {
    id: "c6",
    text: '{"id":"c6","kind":"request","method":"answerPermission","params":{"sessionId":"s1","requestId":"r1","answer":"allow"}}',
    why: "an answer that is not an object with a decision",
  },
  {
    id: "",
    text: `{"id":"${tooLong}","kind":"attach","sessionId":"s1"}`,
    why: "an id that is too long",
  },
  {
    id: "c7",
    text: '{"id":"c7","kind":"response","ok":true,"value":{}}',
    why: "a message only the Host sends",
  },
] as const;

// Texts a Host might send that the Client's side refuses, with the id the refusal keeps.
const refusedByTheClient = [
  {
    id: "",
    text: '{"kind":"event","sessionId":"s1","sequence":0,"event":{"type":"stateChanged","state":"ready"}}',
    why: "an event numbered 0",
  },
  {
    id: "",
    text: '{"kind":"event","sessionId":"s1","sequence":1,"event":{"type":"stateChanged","state":"idle"}}',
    why: "a state the contract does not know",
  },
  {
    id: "h1",
    text: '{"id":"h1","kind":"response","ok":true,"value":{},"failure":{"code":"x","message":"y"}}',
    why: "a response with a value and a failure",
  },
  {
    id: "h2",
    text: '{"id":"h2","kind":"snapshot","part":1,"last":true,"sessionId":"s1","slices":[]}',
    why: "a last part without state and sequence",
  },
  {
    id: "h3",
    text: '{"id":"h3","kind":"attach","sessionId":"s1"}',
    why: "a message only a Client sends",
  },
] as const;

describe("a message that breaks the contract", () => {
  it.each(refusedByTheHost)("is refused by the Host's side: $why", ({ id, text }) => {
    expect.hasAssertions();

    expect(refusalOf(readClientMessage(text))).toStrictEqual(["invalidMessage", id]);
  });

  it.each(refusedByTheClient)("is refused by the Client's side: $why", ({ id, text }) => {
    expect.hasAssertions();

    expect(refusalOf(readHostMessage(text))).toStrictEqual(["invalidMessage", id]);
  });

  it("is answered by the Host with a response that keeps the readable id, and none without", () => {
    expect.hasAssertions();

    const withoutId = answerTo("not JSON");
    const withId = answerTo('{"id":"c3","kind":"request","method":"startSession","params":{}}');

    expect(withoutId).toStrictEqual({
      ok: true,
      value: {
        failure: { code: "invalidMessage", message: "The frame is not JSON." },
        kind: "response",
        ok: false,
      },
    });
    expect(withId).toMatchObject({
      ok: true,
      value: { failure: { code: "invalidMessage" }, id: "c3", kind: "response", ok: false },
    });
  });
});

describe("the second step of reading a response", () => {
  it("refuses a failure code that the method does not declare", () => {
    expect.hasAssertions();

    const response = { ...failedResponse, failure: { code: "unknownProject", message: "No." } };

    expect(readResponseValue("stopTurn", response)).toMatchObject({
      failure: { code: "invalidMessage" },
      ok: false,
    });
  });

  it("passes hostStopping for every method and for an attach: any of them can meet a Host that stops", () => {
    expect.hasAssertions();

    const stopping = { ...failedResponse, failure: { code: "hostStopping", message: "Stopping." } };

    expect(methodNames.map((method) => readResponseValue(method, stopping))).toStrictEqual(
      methodNames.map(() => ({ failure: stopping.failure, ok: false })),
    );
    expect(readAttachFailure(stopping)).toStrictEqual(stopping.failure);
  });

  it("passes harnessUnavailable for an answer to a permission request that the Harness did not take", () => {
    expect.hasAssertions();

    const notTaken = {
      ...failedResponse,
      failure: { code: "harnessUnavailable", message: "The Harness did not take the answer." },
    };

    expect(readResponseValue("answerPermission", notTaken)).toStrictEqual({
      failure: notTaken.failure,
      ok: false,
    });
  });

  it("passes the failure codes an attach can have, and refuses other codes and a value", () => {
    expect.hasAssertions();

    const unknown = { ...refusalWithoutId, failure: { code: "unknownSession", message: "No." } };
    const busy = { ...refusalWithoutId, failure: { code: "sessionBusy", message: "Busy." } };
    const valued = { id: "attach-1", kind: "response", ok: true, value: {} } as const;

    const read = [unknown, busy, valued].map(
      (response: Response) => readAttachFailure(response).code,
    );

    expect(read).toStrictEqual(["unknownSession", "invalidMessage", "invalidMessage"]);
  });
});
