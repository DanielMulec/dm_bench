import type { HostOccurrence, Link } from "./hands.ts";
import type { Frame } from "#host/connections/connection.ts";
import type { MethodName } from "@dm-bench/contract";
import type { Reply } from "#host/sessions/hands.ts";
import { largestFailureMessageLength } from "@dm-bench/contract";

/* How a frame of a connection becomes an event of the Host's table, and how an answer to one
   request goes back on its connection. */

// Where a failure's words are cut from.
const start = 0;

const frameOccurrence = (connection: Link, frame: Frame): HostOccurrence => {
  if (frame.kind === "duplicate") {
    return { event: "duplicateId", payload: { connection, id: frame.id } };
  }

  if (frame.kind === "invalid") {
    return { event: "invalidFrame", payload: { connection, refusal: frame.refusal } };
  }

  return frame.message.kind === "attach"
    ? { event: "attach", payload: { connection, message: frame.message } }
    : { event: "request", payload: { connection, message: frame.message } };
};

// The answer to the request with this id, on this connection. A failure's words are cut to fit.
const replyOn = <Method extends MethodName>(connection: Link, id: string): Reply<Method> => ({
  fail: (code, message): void => {
    connection.respond({
      failure: { code, message: message.slice(start, largestFailureMessageLength) },
      id,
      kind: "response",
      ok: false,
    });
  },
  hold: (): void => {
    connection.hold(id);
  },
  ok: (value): void => {
    connection.respond({ id, kind: "response", ok: true, value });
  },
});

export { frameOccurrence, replyOn };
