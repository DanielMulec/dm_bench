import type { SessionView } from "@dm-bench/contract";

/* What many tests of the Host send and look for: the prompt they send, and what a view of a
   Session shows. */

const hello = [{ text: "Hello", type: "text" }] as const;

const showing =
  (state: SessionView["state"]) =>
  (view: SessionView): boolean =>
    view.state === state;

// The messages of a view's failure items, in order.
const failuresOf = (view: SessionView): readonly string[] =>
  view.items.flatMap((item) => (item.type === "failure" ? [item.message] : []));

// The statuses of a view's permission requests, in order.
const statusesOf = (view: SessionView): readonly string[] =>
  view.items.flatMap((item) => (item.type === "permissionRequest" ? [item.status] : []));

const oneFailure = 1;

// Whether a view shows exactly one failure item.
const withAFailure = (view: SessionView): boolean => failuresOf(view).length === oneFailure;

const typesOf = (view: SessionView): readonly string[] => view.items.map(({ type }) => type);

const none = 0;

// The length of all the text of a view's answers; with pieces of one character, their count.
const textLengthOf = (view: SessionView): number =>
  view.items.reduce((sum, item) => sum + (item.type === "text" ? item.text.length : none), none);

export { failuresOf, hello, showing, statusesOf, textLengthOf, typesOf, withAFailure };
