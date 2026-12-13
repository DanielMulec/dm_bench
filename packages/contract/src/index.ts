/* The contract between the Host and its Clients: every message as a Zod schema, the protocol
   that carries them, and the readers each side checks a frame with. */

export { idSchema } from "./ids.ts";

export type { Failure, ProtocolFailureCode, Result } from "./failure.ts";

export type { FailureCode, MethodName, Params, Value } from "./methods.ts";

export type { ClientMessage, HostMessage, Response } from "./messages.ts";

export {
  readClientMessage,
  readHostMessage,
  readResponseValue,
  writeMessage,
  writeRefusal,
} from "./reading.ts";

export type { Reading, Refusal } from "./reading.ts";
