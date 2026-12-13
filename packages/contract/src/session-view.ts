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

/* The portions of one item received so far, while its last portion has not come. With portion 0
   no run is open. */
interface OpenRun {
  readonly itemId: string;
  readonly portion: number;
  readonly text: string;
}

/* Either the snapshot is still being assembled, or the view is complete and follows events.
   While it is assembled, `items` holds the items in the order they arrived; they are put in the
   order of their positions once, when the last part has come. `run` holds the portions of the
   item that is arriving in portions. */
type Following =
  | {
      readonly items: readonly Item[];
      readonly part: number;
      readonly phase: "assembling";
      readonly run: OpenRun;
    }
  | { readonly phase: "following"; readonly run: OpenRun; readonly view: SessionView };

type Step<Value> = Result<Value, "invalidMessage">;

// What one slice did: the run of portions after it, and the item it completed, if any.
interface Taken {
  readonly completed: readonly Item[];
  readonly run: OpenRun;
}

const refuse = (message: string): Step<never> => ({
  failure: { code: "invalidMessage", message },
  ok: false,
});

const oneMore = 1;

const nothingOpen = 0;

const noRun: OpenRun = { itemId: "", portion: nothingOpen, text: "" };

const nextAfter = (number: number): number => number + oneMore;

const byPosition = (first: Item, second: Item): number => first.position - second.position;

/* Puts an item under its id while the view follows events. An item that keeps its place, or
   that comes after the last one, costs no sort: that is every piece of a streaming answer and
   almost every new item. Any other item puts the list in order again. */
const put = (items: readonly Item[], item: Item): readonly Item[] => {
  const index = items.findLastIndex(({ itemId }) => itemId === item.itemId);

  if (index > -oneMore && items[index]?.position === item.position) {
    return items.with(index, item);
  }

  const lastPosition = items[items.length - oneMore]?.position ?? -oneMore;

  return index === -oneMore && item.position > lastPosition
    ? [...items, item]
    : [...items.filter(({ itemId }) => itemId !== item.itemId), item].toSorted(byPosition);
};

// The items of a complete snapshot in the order of their positions, a repeated id once, the last.
const inOrder = (arrived: readonly Item[]): readonly Item[] =>
  [...new Map(arrived.map((item) => [item.itemId, item])).values()].toSorted(byPosition);

// The item that the joined portions spell, which must be the item they were sent for.
const joinedItem = (itemId: string, text: string): Step<Item> => {
  try {
    const item = itemSchema.safeParse(JSON.parse(text));

    if (!item.success) {
      return refuse(`The joined portions are no item: ${z.prettifyError(item.error)}`);
    }

    return item.data.itemId === itemId
      ? { ok: true, value: item.data }
      : refuse(`The portions of item ${itemId} spell item ${item.data.itemId}.`);
  } catch {
    return refuse("The joined portions are not JSON.");
  }
};

const takePortion = (
  run: OpenRun,
  { itemId, last, portion, text }: Extract<Slice, { readonly portion: number }>,
): Step<Taken> => {
  const continued = run.portion === nothingOpen ? { ...run, itemId } : run;

  if (continued.itemId !== itemId || nextAfter(run.portion) !== portion) {
    return refuse(`Portion ${portion} of item ${itemId} does not continue the portions before it.`);
  }

  if (!last) {
    return { ok: true, value: { completed: [], run: { itemId, portion, text: run.text + text } } };
  }

  const item = joinedItem(itemId, run.text + text);

  return item.ok ? { ok: true, value: { completed: [item.value], run: noRun } } : item;
};

const takeSlice = (run: OpenRun, slice: Slice): Step<Taken> => {
  if ("item" in slice) {
    return run.portion > nothingOpen
      ? refuse(`Item ${slice.item.itemId} came between the portions of another item.`)
      : { ok: true, value: { completed: [slice.item], run: noRun } };
  }

  return takePortion(run, slice);
};

// The items one part completes, in the order they arrived, and the run left open after it.
const takeSlices = (run: OpenRun, slices: readonly Slice[]): Step<Taken> => {
  const completed: Item[] = [];
  let open = run;

  for (const slice of slices) {
    const taken = takeSlice(open, slice);

    if (!taken.ok) {
      return taken;
    }

    completed.push(...taken.value.completed);
    open = taken.value.run;
  }

  return { ok: true, value: { completed, run: open } };
};

// A Client starts to follow a Session when it attaches, before the first part arrives.
const followSession = (): Following => ({
  items: [],
  part: nothingOpen,
  phase: "assembling",
  run: noRun,
});

// The view a complete snapshot gives, its items put in order once.
const finished = (
  items: readonly Item[],
  run: OpenRun,
  { sequence, state }: Extract<Snapshot, { readonly last: true }>,
): Step<Following> => {
  if (run.portion > nothingOpen) {
    return refuse("The snapshot ended between the portions of an item.");
  }

  return {
    ok: true,
    value: { phase: "following", run: noRun, view: { items: inOrder(items), sequence, state } },
  };
};

const takeSnapshotPart = (following: Following, snapshot: Snapshot): Step<Following> => {
  if (following.phase !== "assembling" || snapshot.part !== nextAfter(following.part)) {
    return refuse(`Snapshot part ${snapshot.part} does not follow the parts before it.`);
  }

  const taken = takeSlices(following.run, snapshot.slices);

  if (!taken.ok) {
    return taken;
  }

  const { completed, run } = taken.value;
  const items = [...following.items, ...completed];

  return snapshot.last
    ? finished(items, run, snapshot)
    : { ok: true, value: { items, part: snapshot.part, phase: "assembling", run } };
};

// A piece of a streaming answer, for a text that still streams.
const appendText = (
  items: readonly Item[],
  itemId: string,
  text: string,
): Step<readonly Item[]> => {
  const item = items.findLast((candidate) => candidate.itemId === itemId);

  if (item?.type !== "text") {
    return refuse(`There is no text item ${itemId} to append to.`);
  }

  return item.complete
    ? refuse(`The text of item ${itemId} is complete; nothing more is appended to it.`)
    : { ok: true, value: put(items, { ...item, text: item.text + text }) };
};

// The items after an itemPut event: the item it completed put in its place, if any.
const putSlice = (
  items: readonly Item[],
  run: OpenRun,
  slice: Slice,
): Step<Taken & { readonly items: readonly Item[] }> => {
  const taken = takeSlice(run, slice);

  if (!taken.ok) {
    return taken;
  }

  const [item] = taken.value.completed;

  return { ok: true, value: { ...taken.value, items: item ? put(items, item) : items } };
};

const changedView = (
  view: SessionView,
  run: OpenRun,
  change: Event["event"],
): Step<{
  readonly items: readonly Item[];
  readonly run: OpenRun;
  readonly state: SessionState;
}> => {
  if (change.type === "itemPut") {
    const taken = putSlice(view.items, run, change.slice);

    return taken.ok
      ? { ok: true, value: { items: taken.value.items, run: taken.value.run, state: view.state } }
      : taken;
  }

  if (run.portion > nothingOpen) {
    return refuse(`A ${change.type} event came between the portions of an item.`);
  }

  if (change.type === "stateChanged") {
    return { ok: true, value: { items: view.items, run, state: change.state } };
  }

  const items = appendText(view.items, change.itemId, change.text);

  return items.ok ? { ok: true, value: { items: items.value, run, state: view.state } } : items;
};

const takeEvent = (following: Following, event: Event): Step<Following> => {
  if (following.phase !== "following" || event.sequence !== nextAfter(following.view.sequence)) {
    return refuse(`Event ${event.sequence} does not follow the snapshot and the events before it.`);
  }

  const changed = changedView(following.view, following.run, event.event);

  if (!changed.ok) {
    return changed;
  }

  const { items, run, state } = changed.value;

  return {
    ok: true,
    value: { phase: "following", run, view: { items, sequence: event.sequence, state } },
  };
};

const viewOf = (following: Following): Step<SessionView> =>
  following.phase === "following"
    ? { ok: true, value: following.view }
    : refuse("The snapshot is not complete yet.");

export { followSession, takeEvent, takeSnapshotPart, viewOf };

export type { Following, SessionView };
