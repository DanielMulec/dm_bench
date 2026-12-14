import type { MethodName, Params, Reading, Request, Response } from "@dm-bench/contract";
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
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  largestJsonNesting,
  readAttachFailure,
  readClientMessage,
  readHostMessage,
  readResponseValue,
  writeMessage,
  writeRefusal,
  writeRequest,
} from "@dm-bench/contract";
import { viewAfterParts } from "./follow-through.ts";

const longestId = 100;

const one = 1;

// One character more than an id may have.
const tooLong = `${"x".repeat(longestId)}x`;

const methodNames = Object.values(requests).map(({ method }) => method);

/* JSON sets no limit on how deep its arrays and objects nest, and JSON.parse reads this depth.
   A check that calls itself once for each level runs out of stack long before it. */
const deepNesting = 100_000;

// Arrays inside arrays, this many levels deep, as the text of a frame holds them.
const arraysNested = (levels: number): string => `${"[".repeat(levels)}${"]".repeat(levels)}`;

const nestedArrays = arraysNested(deepNesting);

// A response whose value is arrays inside arrays, this many levels deep.
const responseNested = (levels: number): string =>
  `{"id":"h4","kind":"response","ok":true,"value":${arraysNested(levels)}}`;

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
  {
    id: "",
    text: '{"kind":"response","ok":false,"failure":{"code":"unknownSession","message":"No."}}',
    why: "a response without an id that fails with a code of a method",
  },
  {
    id: "",
    text: '{"kind":"response","ok":false,"failure":{"code":"hostStopping","message":"Stopping."}}',
    why: "a response without an id that fails with another code than invalidMessage",
  },
  {
    id: "h5",
    text: `{"id":"h5","kind":"response","ok":true,"value":${nestedArrays},"extra":1}`,
    why: "a response whose value nests deep, with a field the contract does not know",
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

describe("a JSON value in a message, nested deeper than the contract allows", () => {
  it("is refused with the message's id, also 100,000 levels deep, which no check that calls itself could reach", () => {
    expect.hasAssertions();

    const texts = [largestJsonNesting, largestJsonNesting + one, deepNesting].map((levels) =>
      responseNested(levels),
    );

    expect(texts.map((text) => refusalOf(readHostMessage(text)))).toStrictEqual([
      ["accepted", ""],
      ["invalidMessage", "h4"],
      ["invalidMessage", "h4"],
    ]);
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

    const failedAttach = { ...failedResponse, id: "attach-1" };
    const unknown = { ...failedAttach, failure: { code: "unknownSession", message: "No." } };
    const busy = { ...failedAttach, failure: { code: "sessionBusy", message: "Busy." } };
    const valued = { id: "attach-1", kind: "response", ok: true, value: {} } as const;

    const read = [unknown, busy, valued].map(
      (response: Response) => readAttachFailure(response).code,
    );

    expect(read).toStrictEqual(["unknownSession", "invalidMessage", "invalidMessage"]);
  });
});

describe("the text of a request", () => {
  it("ties the params to the method, also when the method is one of several", () => {
    expect.hasAssertions();

    type AddOrStop = Request<"addProject" | "stopTurn">;

    // The params of stopTurn sent under the name addProject: the compiler refuses it.
    expectTypeOf<{
      id: string;
      kind: "request";
      method: "addProject";
      params: Params<"stopTurn">;
    }>().not.toExtend<AddOrStop>();

    const request: AddOrStop = requests.stopTurn;

    expect(readClientMessage(writeRequest(request))).toStrictEqual({ ok: true, value: request });
  });
});
