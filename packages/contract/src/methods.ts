import type { ProtocolFailureCode } from "./failure.ts";
import { idSchema } from "./ids.ts";
import { promptSchema } from "./prompt.ts";
import { z } from "zod";

// The longest folder path a Project may have, in characters. macOS allows 1,024 bytes.
const largestPathLength = 4096;

const nothing = z.strictObject({}).readonly();

/* Every method a Client can call on the Host: what it sends, what it gets back when the call
   succeeds, and the closed list of ways the call can fail. A request names one of them. Every
   method about a Session names it; adding a Project and starting a Session are about none yet. */
const methods = {
  addProject: {
    failures: [],
    params: z.strictObject({ path: z.string().nonempty().max(largestPathLength) }).readonly(),
    value: z.strictObject({ projectId: idSchema }).readonly(),
  },
  /* The answer to a permission request is an object with fields, so that a note and a scope can
     be added to it later ("deny with a note", "allow for the rest of the Session").
     `harnessUnavailable`: the Harness did not take the answer, and the request stays open. */
  answerPermission: {
    failures: ["unknownSession", "requestNotOpen", "harnessUnavailable"],
    params: z
      .strictObject({
        answer: z.strictObject({ decision: z.enum(["allow", "deny"]) }).readonly(),
        requestId: idSchema,
        sessionId: idSchema,
      })
      .readonly(),
    value: nothing,
  },
  /* `harnessUnavailable` says in its message why the Harness cannot run, for example that
     Claude Code was not found. */
  sendPrompt: {
    failures: ["unknownSession", "sessionBusy", "harnessUnavailable"],
    params: z.strictObject({ prompt: promptSchema, sessionId: idSchema }).readonly(),
    value: nothing,
  },
  startSession: {
    failures: ["unknownProject"],
    params: z.strictObject({ projectId: idSchema }).readonly(),
    value: z.strictObject({ sessionId: idSchema }).readonly(),
  },
  // A stop that the Host cannot confirm is never reported as a successful one (ADR 0012).
  stopTurn: {
    failures: ["unknownSession", "stopNotConfirmed"],
    params: z.strictObject({ sessionId: idSchema }).readonly(),
    value: nothing,
  },
} as const;

type Methods = typeof methods;

type MethodName = keyof Methods;

type Params<Method extends MethodName> = z.infer<Methods[Method]["params"]>;

type Value<Method extends MethodName> = z.infer<Methods[Method]["value"]>;

type FailureCode<Method extends MethodName> =
  | Methods[Method]["failures"][number]
  | ProtocolFailureCode;

export { methods };

export type { FailureCode, MethodName, Params, Value };
