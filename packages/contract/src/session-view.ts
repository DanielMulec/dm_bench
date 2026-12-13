import type { Event, Snapshot } from "./messages.ts";
import type { Item, Slice } from "./items.ts";
import type { Result } from "./failure.ts";
import type { SessionState } from "./session-state.ts";
import { itemSchema } from "./items.ts";
import { z } from "zod";

/* The Client's half of attach: what a Client holds for one Session, built from the snapshot's
   parts and kept up to date by the Session's events. Each step checks what the protocol
   promises: parts and events in order with no gap or repeat, and the portions of one item one
   after the other. A step that breaks a promise is refused, and the Client attaches again.

   The items are in the order of their positions. An item that is put again goes after the
   other items with its position, as if it had been put last. A large Session has tens of
   thousands of items, so no step sorts them unless an item changes its place. */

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

/* The items of a snapshot that is being assembled, part by part. Each part adds a link instead
   of a copy of everything before it, so that a snapshot of many small parts costs no more than
   one large part. The empty tuple is the start. */
type Arrived = readonly [] | readonly [earlier: Arrived, items: readonly Item[]];

/* Either the snapshot is still being assembled, or the view is complete and follows events.
   `run` holds the portions of the item that is arriving in portions. */
type Following =
  | {
      readonly arrived: Arrived;
      readonly part: number;
      readonly phase: "assembling";
      readonly run: OpenRun;
    }
  | { readonly phase: "following"; readonly run: OpenRun; readonly view: SessionView };

type Step<Value> = Result<Value, "invalidMessage">;

/* What one slice did. A slice completes at most one item: a whole item, or the last portion of
   one; the other portions only extend the run. */
interface Taken {
  readonly item?: Item;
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

/* Whether an item can stand at this index of the list without a sort: no item before it has a
   later position, and no item after it has the same or an earlier one. */
const fitsAt = (items: readonly Item[], index: number, { position }: Item): boolean =>
  (items[index - oneMore]?.position ?? position) <= position &&
  (items[index + oneMore]?.position ?? Number.POSITIVE_INFINITY) > position;

/* Puts an item under its id while the view follows events. The pieces of a streaming answer
   and almost every new item keep their place or come last, so only an item that moves among
   the others costs a sort. */
const put = (items: readonly Item[], item: Item): readonly Item[] => {
  const index = items.findLastIndex(({ itemId }) => itemId === item.itemId);

  if (index > -oneMore && fitsAt(items, index, item)) {
    return items.with(index, item);
  }

  const others = index > -oneMore ? items.toSpliced(index, oneMore) : items;

  return fitsAt([...others, item], others.length, item)
    ? [...others, item]
    : [...others, item].toSorted(byPosition);
};

const isLink = (arrived: Arrived): arrived is readonly [Arrived, readonly Item[]] =>
  arrived.length > nothingOpen;

// The items of each part, the first part first.
const partsOf = (arrived: Arrived): readonly (readonly Item[])[] => {
  const parts: (readonly Item[])[] = [];
  let link = arrived;

  while (isLink(link)) {
    const [earlier, items] = link;

    parts.push(items);
    link = earlier;
  }

  return parts.toReversed();
};

/* The items of a complete snapshot, in the order of their positions. An id that came twice
   keeps its last item, in the place of its last arrival, as if it had been put twice. */
const inOrder = (arrived: Arrived): readonly Item[] => {
  const byId = new Map<string, Item>();

  for (const item of partsOf(arrived).flat()) {
    byId.delete(item.itemId);
    byId.set(item.itemId, item);
  }

  return [...byId.values()].toSorted(byPosition);
};

// The joined portions are checked like any message, and must spell the item they were sent for.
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
    return { ok: true, value: { run: { itemId, portion, text: run.text + text } } };
  }

  const item = joinedItem(itemId, run.text + text);

  return item.ok ? { ok: true, value: { item: item.value, run: noRun } } : item;
};

const takeSlice = (run: OpenRun, slice: Slice): Step<Taken> => {
  if ("item" in slice) {
    return run.portion > nothingOpen
      ? refuse(`Item ${slice.item.itemId} came between the portions of another item.`)
      : { ok: true, value: { item: slice.item, run: noRun } };
  }

  return takePortion(run, slice);
};

/* A part's items are kept in the order they arrived; they are put in the order of their
   positions once, when the last part has come. */
const takeSlices = (
  run: OpenRun,
  slices: readonly Slice[],
): Step<{ readonly items: readonly Item[]; readonly run: OpenRun }> => {
  const items: Item[] = [];
  let open = run;

  for (const slice of slices) {
    const taken = takeSlice(open, slice);

    if (!taken.ok) {
      return taken;
    }

    items.push(...(taken.value.item ? [taken.value.item] : []));
    open = taken.value.run;
  }

  return { ok: true, value: { items, run: open } };
};

// A Client starts to follow a Session when it attaches, before the first part arrives.
const followSession = (): Following => ({
  arrived: [],
  part: nothingOpen,
  phase: "assembling",
  run: noRun,
});

// A snapshot must not end inside an item's portions, or the Client would show half an item.
const finished = (
  arrived: Arrived,
  run: OpenRun,
  { sequence, state }: Extract<Snapshot, { readonly last: true }>,
): Step<Following> => {
  if (run.portion > nothingOpen) {
    return refuse("The snapshot ended between the portions of an item.");
  }

  return {
    ok: true,
    value: { phase: "following", run: noRun, view: { items: inOrder(arrived), sequence, state } },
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

  const { items, run } = taken.value;
  const arrived: Arrived = [following.arrived, items];

  return snapshot.last
    ? finished(arrived, run, snapshot)
    : { ok: true, value: { arrived, part: snapshot.part, phase: "assembling", run } };
};

// An item says it is complete only when nothing more streams into it, so a later piece is refused.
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

interface Changed {
  readonly items: readonly Item[];
  readonly run: OpenRun;
  readonly state: SessionState;
}

// An itemPut changes the items only when its slice completes an item.
const putSlice = (view: SessionView, run: OpenRun, slice: Slice): Step<Changed> => {
  const taken = takeSlice(run, slice);

  if (!taken.ok) {
    return taken;
  }

  const { item } = taken.value;
  const items = item ? put(view.items, item) : view.items;

  return { ok: true, value: { items, run: taken.value.run, state: view.state } };
};

const changedView = (view: SessionView, run: OpenRun, change: Event["event"]): Step<Changed> => {
  if (change.type === "itemPut") {
    return putSlice(view, run, change.slice);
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
