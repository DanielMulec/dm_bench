/* The contract between the Host and its Clients: every message as a Zod schema, the protocol
   that carries them, and the readers each side checks a frame with. */

export { largestFailureMessageLength } from "./failure.ts";

export type { Failure, ProtocolFailureCode, Result } from "./failure.ts";

export type { FailureCode, MethodName, Params, Value } from "./methods.ts";

export type {
  AttachFailureCode,
  ClientMessage,
  Event,
  HostMessage,
  Response,
  Snapshot,
} from "./messages.ts";

export {
  readAttachFailure,
  readClientMessage,
  readHostMessage,
  readResponseValue,
  writeMessage,
  writeRefusal,
  writeRequest,
} from "./reading.ts";

export type { Reading, Refusal, Request } from "./reading.ts";

export { followSession, takeEvent, takeSnapshotPart, viewOf } from "./session-view.ts";

export type { Following, SessionView } from "./session-view.ts";

export { toolNameSchema } from "./items.ts";

export type { Item, Slice } from "./items.ts";

export type { SessionState } from "./session-state.ts";

export { itemPutEvents, snapshotParts, textAppendedEvents } from "./parts.ts";

export { MessageLimit, smallestMessageLimit } from "./message-limit.ts";

export type { ItemPut, SessionNow, TextAppended } from "./parts.ts";

export { jsonValueSchema, largestJsonNesting, largestJsonText, largestJsonValues } from "./json.ts";

export type { JsonValue } from "./json.ts";
