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
   `run` holds the portions of the item that is arriving in portions. */
type Following =
  | {
      readonly items: readonly Item[];
      readonly part: number;
      readonly phase: "assembling";
      readonly run: OpenRun;
    }
  | { readonly phase: "following"; readonly run: OpenRun; readonly view: SessionView };

type Step<Value> = Result<Value, "invalidMessage">;

interface Taken {
  readonly items: readonly Item[];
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

// Puts an item in its place by position, or in the place of the item with its id.
const put = (items: readonly Item[], item: Item): readonly Item[] =>
  [...items.filter(({ itemId }) => itemId !== item.itemId), item].toSorted(
    (first, second) => first.position - second.position,
  );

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
  { items, run }: Taken,
  { itemId, last, portion, text }: Extract<Slice, { readonly portion: number }>,
): Step<Taken> => {
  const continued = run.portion === nothingOpen ? { ...run, itemId } : run;

  if (continued.itemId !== itemId || nextAfter(run.portion) !== portion) {
    return refuse(`Portion ${portion} of item ${itemId} does not continue the portions before it.`);
  }

  if (!last) {
    return { ok: true, value: { items, run: { itemId, portion, text: run.text + text } } };
  }

  const item = joinedItem(itemId, run.text + text);

  return item.ok ? { ok: true, value: { items: put(items, item.value), run: noRun } } : item;
};

const takeSlice = (taken: Taken, slice: Slice): Step<Taken> => {
  if ("item" in slice) {
    return taken.run.portion > nothingOpen
      ? refuse(`Item ${slice.item.itemId} came between the portions of another item.`)
      : { ok: true, value: { items: put(taken.items, slice.item), run: noRun } };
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
  run: noRun,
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

  if (taken.value.run.portion > nothingOpen) {
    return refuse("The snapshot ended between the portions of an item.");
  }

  const view = { items: taken.value.items, sequence: snapshot.sequence, state: snapshot.state };

  return { ok: true, value: { phase: "following", run: noRun, view } };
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
  run: OpenRun,
  change: Event["event"],
): Step<Taken & { readonly state: SessionState }> => {
  if (change.type === "itemPut") {
    const taken = takeSlice({ items: view.items, run }, change.slice);

    return taken.ok ? { ok: true, value: { ...taken.value, state: view.state } } : taken;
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
