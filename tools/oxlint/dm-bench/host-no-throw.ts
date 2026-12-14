import type { Lint, Syntax } from "./syntax.ts";
import { defineRule } from "@oxlint/plugins";
import { memberName } from "./syntax.ts";

// `Promise`, also read from the global object: `globalThis.Promise`, `globalThis["Promise"]`.
const namesPromise = (node: Syntax): boolean =>
  (node.type === "Identifier" && node.name === "Promise") ||
  (node.type === "MemberExpression" && memberName(node) === "Promise");

const isPromiseReject = (node: Syntax): boolean =>
  node.type === "MemberExpression" && namesPromise(node.object) && memberName(node) === "reject";

/* The rule dm-bench/host-no-throw: a failure the Host makes is a typed result that its caller
   must look at (CODING_STANDARDS.md, "Failures as typed results"), never a throw that skips every
   caller between it and a catch, and never a rejected promise, which is a throw that comes later.
   What other code throws is caught where the Host calls that code. */
const hostNoThrow = defineRule({
  create: (context: Lint) => ({
    MemberExpression: (node: Syntax): void => {
      if (isPromiseReject(node)) {
        context.report({ loc: node.loc, messageId: "reject" });
      }
    },
    ThrowStatement: (node: Syntax): void => {
      context.report({ loc: node.loc, messageId: "throw" });
    },
  }),
  meta: {
    docs: { description: "A failure of the Host is a typed result, not a throw." },
    messages: {
      reject: "A failure of the Host is a typed result: return it instead of rejecting with it.",
      throw: "A failure of the Host is a typed result: return it instead of throwing it.",
    },
    type: "problem",
  },
});

export { hostNoThrow };
