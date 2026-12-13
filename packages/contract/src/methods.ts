import type { ProtocolFailureCode } from "./failure.ts";
import { idSchema } from "./ids.ts";
import { z } from "zod";

/* Every method a Client can call on the Host: what it sends, what it gets back when the call
   succeeds, and the closed list of ways the call can fail. A request names one of them. */
const methods = {
  startSession: {
    failures: ["unknownProject"],
    params: z.strictObject({ projectId: idSchema }).readonly(),
    value: z.strictObject({ sessionId: idSchema }).readonly(),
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
