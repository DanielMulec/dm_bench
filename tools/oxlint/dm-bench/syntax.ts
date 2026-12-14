import type { Context, ESTree } from "@oxlint/plugins";

/* Oxlint hands a rule a syntax tree that can be written to. A rule only reads it, and takes it
   read-only all the way down, as the standard on readonly parameters asks. */
type Read<Value> = { readonly [Key in keyof Value]: Read<Value[Key]> };

/* Any part of the syntax tree. Oxlint types every visitor of a rule with it: its `Visitor` gives
   each kind of node its own type, but also asks that every visitor take any node. So a visitor of
   ours checks the kind of the node it is handed, though Oxlint hands it only that kind, and the
   check cannot go: without it the node's own properties cannot be read. */
type Syntax = Read<ESTree.Node>;

/* The part of Oxlint's context a rule of ours uses. A report names its place by `loc`, because
   `report` takes a node only as one that can be written to. */
interface Lint {
  readonly cwd: string;
  readonly filename: string;
  readonly options: readonly unknown[];
  readonly report: Context["report"];
}

// A template without a substitution is one text.
const oneText = 1;

/* What a literal says, as text: `"then"` gives then, `0` gives 0, and a template without a
   substitution, `` `then` ``, gives then. A regular expression gives nothing: no rule of ours
   looks for one; nor does a template with a substitution, whose text is known only when it runs. */
const literalText = (node: Syntax): string => {
  if (node.type === "TemplateLiteral") {
    const [only] = node.quasis;

    return node.quasis.length === oneText && only ? (only.value.cooked ?? "") : "";
  }

  return node.type === "Literal" && !("regex" in node) ? String(node.value) : "";
};

// The name a member expression reads, whether written `object.name` or `object["name"]`.
const memberName = (node: Read<ESTree.MemberExpression>): string => {
  const { property } = node;

  return property.type === "Identifier" && !node.computed ? property.name : literalText(property);
};

export { literalText, memberName };

export type { Lint, Syntax };
