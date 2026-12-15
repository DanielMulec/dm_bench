import type { Lint, Syntax } from "./syntax.ts";
import { literalText, memberName, writtenName } from "./syntax.ts";
import { placeOf, placesOf, placesOption } from "./places.ts";
import type { Place } from "./places.ts";
import type { Visitor } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

/* The rule dm-bench/host-background-work-in-one-place: work that takes time starts in one place,
   which owns its failures (CODING_STANDARDS.md, "One place starts background work"). Everywhere
   else a step of the Host runs to its end without waiting, so that no change of state is half done
   when the next event looks at it. */

// The functions that run code later, outside the step that calls them.
const later = new Set(["nextTick", "queueMicrotask", "setImmediate", "setInterval", "setTimeout"]);

// What runs code when a promise settles.
const onSettled = new Set(["catch", "finally", "then"]);

// Node's process, as a module, which holds nextTick.
const processModules = new Set(["node:process", "process"]);

// An import of a type only, by the whole declaration or by the one name.
const importsAType = (node: Syntax): boolean =>
  (node.type === "ImportSpecifier" && node.importKind === "type") ||
  (node.parent?.type === "ImportDeclaration" && node.parent.importKind === "type");

// Node's timers, as a module, and their promises.
const timerModules = new Set(["node:timers", "node:timers/promises", "timers", "timers/promises"]);

// A name that is imported is refused with its import, not a second time on its own.
const namesAnImport = (node: Syntax): boolean =>
  node.parent?.type === "ImportSpecifier" || node.parent?.type === "ExportSpecifier";

// The parts of TypeScript's syntax that hold a value, such as `value as Type`.
const holdsAValue = new Set([
  "TSAsExpression",
  "TSInstantiationExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
]);

/* `Promise<T>` and `typeof Promise` only say what a value is, and start nothing. The rule asks it
   only of Promise: a timer function is refused also as a type (docs/checks.md says why). */
const namesAType = (node: Syntax): boolean => {
  const parent = node.parent?.type ?? "";

  return parent.startsWith("TS") && !holdsAValue.has(parent);
};

// A report of something that only some places may use, with its name.
type Refuse = (node: Syntax, what: string) => void;

// The module that an import, a dynamic import or an export from a module names.
const moduleOf = (node: Syntax): string => {
  const fromModule =
    node.type === "ImportDeclaration" ||
    node.type === "ImportExpression" ||
    node.type === "ExportAllDeclaration" ||
    node.type === "ExportNamedDeclaration";

  return fromModule && node.source !== null ? literalText(node.source) : "";
};

/* What only the owner may use: the functions that run code later, Node's timers, Promise as a
   value, and what runs code when a promise settles. */
const ownerOnlyVisitor = (refuse: Refuse): Visitor => {
  const refuseTimers = (node: Syntax): void => {
    if (timerModules.has(moduleOf(node))) {
      refuse(node, "an import of Node's timers");
    }
  };

  // A name written as a string, which the identifier's own check does not see.
  const refuseByName = (node: Syntax, name: string): void => {
    if (later.has(name)) {
      refuse(node, name);
    }

    if (name === "Promise") {
      refuse(node, "Promise as a value");
    }
  };

  return {
    ExportAllDeclaration: refuseTimers,
    ExportNamedDeclaration: refuseTimers,
    Identifier: (node: Syntax): void => {
      if (node.type === "Identifier" && later.has(node.name) && !namesAnImport(node)) {
        refuse(node, node.name);
      }

      if (node.type === "Identifier" && node.name === "Promise" && !namesAType(node)) {
        refuse(node, "Promise as a value");
      }
    },
    ImportDeclaration: refuseTimers,
    ImportExpression: refuseTimers,
    /* `nextTick` imported from Node's process, also under another name, as a value (Node's
       timers are refused whole, and an import of only its type starts nothing). */
    ImportSpecifier: (node: Syntax): void => {
      const name = node.type === "ImportSpecifier" ? writtenName(node.imported) : "";

      const fromProcess = node.parent !== null && processModules.has(moduleOf(node.parent));

      if (later.has(name) && fromProcess && !importsAType(node)) {
        refuse(node, `an import of ${name}`);
      }
    },
    MemberExpression: (node: Syntax): void => {
      const name = node.type === "MemberExpression" ? memberName(node) : "";

      if (onSettled.has(name)) {
        refuse(node, `.${name}`);
      }

      /* `globalThis["setTimeout"]`, `globalThis["Promise"]`; a name written as an identifier,
         such as `process.nextTick`, is refused as an identifier. */
      if (node.type === "MemberExpression" && node.computed) {
        refuseByName(node, name);
      }
    },
    /* A destructuring that takes one of them by its name written as a string, such as
       `const { "setTimeout": schedule } = globalThis`; a name written as an identifier is refused
       as an identifier. */
    Property: (node: Syntax): void => {
      if (node.type === "Property" && node.parent.type === "ObjectPattern") {
        refuseByName(node, literalText(node.key));
      }
    },
  };
};

/* Waiting, which only the owner and the edges that await may do: an `async` function, which
   can wait, an `await`, and a `for await`. */
const waitingVisitor = (refuse: Refuse): Visitor => {
  const refuseAsync = (node: Syntax): void => {
    const aFunction =
      node.type === "ArrowFunctionExpression" ||
      node.type === "FunctionDeclaration" ||
      node.type === "FunctionExpression";

    if (aFunction && node.async) {
      refuse(node, "async");
    }
  };

  return {
    ArrowFunctionExpression: refuseAsync,
    AwaitExpression: (node: Syntax): void => {
      refuse(node, "await");
    },
    ForOfStatement: (node: Syntax): void => {
      if (node.type === "ForOfStatement" && node.await) {
        refuse(node, "for await");
      }
    },
    FunctionDeclaration: refuseAsync,
    FunctionExpression: refuseAsync,
    // An `await using` waits for its value's disposal, also at the top of a module.
    VariableDeclaration: (node: Syntax): void => {
      if (node.type === "VariableDeclaration" && node.kind === "await using") {
        refuse(node, "await using");
      }
    },
  };
};

const visitorOf = (place: Place, ownerOnly: Refuse, waiting: Refuse): Visitor => {
  if (place === "owner") {
    return {};
  }

  return place === "edge"
    ? ownerOnlyVisitor(ownerOnly)
    : { ...ownerOnlyVisitor(ownerOnly), ...waitingVisitor(waiting) };
};

const hostBackgroundWorkInOnePlace = defineRule({
  create: (context: Lint) => {
    const places = placesOf(context);
    const place = placeOf(context, places);

    const data = { edges: places.edges.join(", "), owner: places.owner.join(", ") };

    const refuseWith =
      (messageId: "ownerOnly" | "waits"): Refuse =>
      (node, what) => {
        context.report({ data: { ...data, what }, loc: node.loc, messageId });
      };

    return visitorOf(place, refuseWith("ownerOnly"), refuseWith("waits"));
  },
  meta: {
    docs: { description: "Work that takes time starts in one place of the Host, which owns it." },
    messages: {
      ownerOnly:
        "`{{what}}` is work that takes time, which only {{owner}} starts and owns: hand it there.",
      waits:
        "`{{what}}` waits, which a step of the Host never does: only {{edges}} await, and {{owner}} owns the waiting.",
    },
    schema: [placesOption],
    type: "problem",
  },
});

export { hostBackgroundWorkInOnePlace };
