import type { Event, Snapshot } from "./messages.ts";
import type { Item, Slice } from "./items.ts";
import type { Result } from "./failure.ts";
import type { SessionState } from "./session-state.ts";
import { itemSchema } from "./items.ts";
import { z } from "zod";

/* The Client's half of attach: what a Client holds for one Session, built from the snapshot's
   parts and kept up to date by the Session's events. Each step checks what the protocol
   promises: parts and events in order with no gap or repeat, and the portions of one item one
   after the other. A step that breaks a promise is refused, and the Client attaches again. */

interface SessionView {
  readonly items: readonly Item[];
  readonly sequence: number;
  readonly state: SessionState;
}

// The portions of one item received so far, while its last portion has not come.
interface OpenRun {
  readonly itemId: string;
  readonly portion: number;
  readonly text: string;
}

/* Either the snapshot is still being assembled, or the view is complete and follows events.
   `runs` holds the one open run of portions, or none. */
type Following =
  | {
      readonly items: readonly Item[];
      readonly part: number;
      readonly phase: "assembling";
      readonly runs: readonly OpenRun[];
    }
  | { readonly phase: "following"; readonly runs: readonly OpenRun[]; readonly view: SessionView };

type Step<Value> = Result<Value, "invalidMessage">;

interface Taken {
  readonly items: readonly Item[];
  readonly runs: readonly OpenRun[];
}

const refuse = (message: string): Step<never> => ({
  failure: { code: "invalidMessage", message },
  ok: false,
});

const oneMore = 1;

const nothingOpen = 0;

const nextAfter = (number: number): number => number + oneMore;

// Puts an item in its place by position, or in the place of the item with its id.
const put = (items: readonly Item[], item: Item): readonly Item[] =>
  [...items.filter(({ itemId }) => itemId !== item.itemId), item].toSorted(
    (first, second) => first.position - second.position,
  );

const joinedItem = (text: string): Step<Item> => {
  try {
    const item = itemSchema.safeParse(JSON.parse(text));

    return item.success
      ? { ok: true, value: item.data }
      : refuse(`The joined portions are no item: ${z.prettifyError(item.error)}`);
  } catch {
    return refuse("The joined portions are not JSON.");
  }
};

const takePortion = (
  { items, runs }: Taken,
  { itemId, last, portion, text }: Extract<Slice, { readonly portion: number }>,
): Step<Taken> => {
  const [run = { itemId, portion: nothingOpen, text: "" }] = runs;

  if (run.itemId !== itemId || nextAfter(run.portion) !== portion) {
    return refuse(`Portion ${portion} of item ${itemId} does not continue the portions before it.`);
  }

  if (!last) {
    return { ok: true, value: { items, runs: [{ itemId, portion, text: run.text + text }] } };
  }

  const item = joinedItem(run.text + text);

  return item.ok ? { ok: true, value: { items: put(items, item.value), runs: [] } } : item;
};

const takeSlice = (taken: Taken, slice: Slice): Step<Taken> => {
  if ("item" in slice) {
    return taken.runs.length > nothingOpen
      ? refuse(`Item ${slice.item.itemId} came between the portions of another item.`)
      : { ok: true, value: { items: put(taken.items, slice.item), runs: [] } };
  }

  return takePortion(taken, slice);
};

const takeSlices = (taken: Taken, slices: readonly Slice[]): Step<Taken> => {
  let sofar: Step<Taken> = { ok: true, value: taken };

  for (const slice of slices) {
    if (!sofar.ok) {
      return sofar;
    }

    sofar = takeSlice(sofar.value, slice);
  }

  return sofar;
};

// A Client starts to follow a Session when it attaches, before the first part arrives.
const followSession = (): Following => ({
  items: [],
  part: nothingOpen,
  phase: "assembling",
  runs: [],
});

const takeSnapshotPart = (following: Following, snapshot: Snapshot): Step<Following> => {
  if (following.phase !== "assembling" || snapshot.part !== nextAfter(following.part)) {
    return refuse(`Snapshot part ${snapshot.part} does not follow the parts before it.`);
  }

  const taken = takeSlices(following, snapshot.slices);

  if (!taken.ok || !snapshot.last) {
    return taken.ok
      ? { ok: true, value: { ...taken.value, part: snapshot.part, phase: "assembling" } }
      : taken;
  }

  if (taken.value.runs.length > nothingOpen) {
    return refuse("The snapshot ended between the portions of an item.");
  }

  const view = { items: taken.value.items, sequence: snapshot.sequence, state: snapshot.state };

  return { ok: true, value: { phase: "following", runs: [], view } };
};

const appendText = (
  items: readonly Item[],
  itemId: string,
  text: string,
): Step<readonly Item[]> => {
  const item = items.find((candidate) => candidate.itemId === itemId);

  return item?.type === "text"
    ? { ok: true, value: put(items, { ...item, text: item.text + text }) }
    : refuse(`There is no text item ${itemId} to append to.`);
};

const changedView = (
  view: SessionView,
  runs: readonly OpenRun[],
  change: Event["event"],
): Step<Taken & { readonly state: SessionState }> => {
  if (change.type === "itemPut") {
    const taken = takeSlice({ items: view.items, runs }, change.slice);

    return taken.ok ? { ok: true, value: { ...taken.value, state: view.state } } : taken;
  }

  if (runs.length > nothingOpen) {
    return refuse(`A ${change.type} event came between the portions of an item.`);
  }

  if (change.type === "stateChanged") {
    return { ok: true, value: { items: view.items, runs, state: change.state } };
  }

  const items = appendText(view.items, change.itemId, change.text);

  return items.ok ? { ok: true, value: { items: items.value, runs, state: view.state } } : items;
};

const takeEvent = (following: Following, event: Event): Step<Following> => {
  if (following.phase !== "following" || event.sequence !== nextAfter(following.view.sequence)) {
    return refuse(`Event ${event.sequence} does not follow the snapshot and the events before it.`);
  }

  const changed = changedView(following.view, following.runs, event.event);

  if (!changed.ok) {
    return changed;
  }

  const { items, runs, state } = changed.value;

  return {
    ok: true,
    value: { phase: "following", runs, view: { items, sequence: event.sequence, state } },
  };
};

const viewOf = (following: Following): Step<SessionView> =>
  following.phase === "following"
    ? { ok: true, value: following.view }
    : refuse("The snapshot is not complete yet.");

export { followSession, takeEvent, takeSnapshotPart, viewOf };

export type { Following, SessionView };
