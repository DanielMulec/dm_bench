import type {
  Event,
  Item,
  MethodName,
  Request,
  Response,
  Snapshot,
  Value,
} from "@dm-bench/contract";

/* One valid example of every message of the contract, as a Host or a Client sends it. The types
   demand one example for every method, every event and every item, so that a new one cannot be
   added without its example. The tests read each with the reader of its side, and the report's
   list of messages is printed from here. */

type Requests = { readonly [Method in MethodName]: Request<Method> };

type Values = { readonly [Method in MethodName]: Value<Method> };

type Events = Readonly<Record<Event["event"]["type"], Event>>;

type Items = Readonly<Record<Item["type"], Item>>;

const requests: Requests = {
  addProject: {
    id: "request-1",
    kind: "request",
    method: "addProject",
    params: { path: "/Users/daniel/Projekte/dm_bench" },
  },
  answerPermission: {
    id: "request-4",
    kind: "request",
    method: "answerPermission",
    params: {
      answer: { decision: "allow" },
      requestId: "request-of-turn-1",
      sessionId: "session-1",
    },
  },
  sendPrompt: {
    id: "request-3",
    kind: "request",
    method: "sendPrompt",
    params: {
      prompt: [{ text: "Add a test for the parser.", type: "text" }],
      sessionId: "session-1",
    },
  },
  startSession: {
    id: "request-2",
    kind: "request",
    method: "startSession",
    params: { projectId: "project-1" },
  },
  stopTurn: {
    id: "request-5",
    kind: "request",
    method: "stopTurn",
    params: { sessionId: "session-1" },
  },
};

const values: Values = {
  addProject: { projectId: "project-1" },
  answerPermission: {},
  sendPrompt: {},
  startSession: { sessionId: "session-1" },
  stopTurn: {},
};

const failedResponse: Response = {
  failure: { code: "sessionBusy", message: "Session session-1 is running a turn." },
  id: "request-3",
  kind: "response",
  ok: false,
};

// The Host's answer to a message whose id it could not read.
const refusalWithoutId: Response = {
  failure: { code: "invalidMessage", message: "The frame is not JSON." },
  kind: "response",
  ok: false,
};

const items: Items = {
  failure: {
    itemId: "item-5",
    message: "Claude Code ended unexpectedly.",
    position: 4,
    type: "failure",
  },
  permissionRequest: {
    input: { command: "pnpm test", description: "Run the tests" },
    itemId: "item-3",
    position: 2,
    requestId: "request-of-turn-1",
    status: "open",
    toolName: "Bash",
    type: "permissionRequest",
  },
  prompt: {
    content: [{ text: "Add a test for the parser.", type: "text" }],
    itemId: "item-1",
    position: 0,
    type: "prompt",
  },
  text: { complete: false, itemId: "item-2", position: 1, text: "I will add", type: "text" },
};

const firstPart: Snapshot = {
  id: "attach-1",
  kind: "snapshot",
  last: false,
  part: 1,
  sessionId: "session-1",
  slices: [{ item: items.permissionRequest }, { item: items.text }],
};

const lastPart: Snapshot = {
  id: "attach-1",
  kind: "snapshot",
  last: true,
  part: 2,
  sequence: 7,
  sessionId: "session-1",
  slices: [
    { itemId: "item-1", last: false, portion: 1, text: '{"content":[{"text":"Add a test' },
    {
      itemId: "item-1",
      last: true,
      portion: 2,
      text: ' for the parser.","type":"text"}],"itemId":"item-1","position":0,"type":"prompt"}',
    },
  ],
  state: "waitingForAnswer",
};

const events: Events = {
  itemPut: {
    event: { slice: { item: items.failure }, type: "itemPut" },
    kind: "event",
    sequence: 10,
    sessionId: "session-1",
  },
  stateChanged: {
    event: { state: "running", type: "stateChanged" },
    kind: "event",
    sequence: 8,
    sessionId: "session-1",
  },
  textAppended: {
    event: { itemId: "item-2", text: " a test.", type: "textAppended" },
    kind: "event",
    sequence: 9,
    sessionId: "session-1",
  },
};

const attach = { id: "attach-1", kind: "attach", sessionId: "session-1" } as const;

export {
  attach,
  events,
  failedResponse,
  firstPart,
  items,
  lastPart,
  refusalWithoutId,
  requests,
  values,
};
