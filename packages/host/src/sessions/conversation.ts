import type { Event, Item, Result, SessionState } from "@dm-bench/contract";
import { itemPutEvents, snapshotParts, textAppendedEvents, writeMessage } from "@dm-bench/contract";

/* What a Session holds for its Clients: its items in the order of their positions, the number of
   its last event, the state it shows, and the connections attached to it. Every change goes to
   every attached connection as events within the message limit, numbered without gap. Attaching
   sends the snapshot and attaches the connection in one step, so that no event falls between. */

// A connection, as far as a Session sends to it.
interface Watcher {
  readonly send: (text: string) => void;
}

type TextItem = Extract<Item, { readonly type: "text" }>;

// The id and position of a new item: after every item so far. A position is the item's index.
interface Place {
  readonly itemId: string;
  readonly position: number;
}

// The number of the event before the first.
const start = 0;

// Each event's sequence number is one more than the last.
const step = 1;

/* The contract cuts to a limit at least its smallest, and limitsOf never gives a smaller one; a
   cut that fails would send nothing. */
const partsWithin = <Part>(parts: Result<readonly Part[], "limitTooSmall">): readonly Part[] =>
  parts.ok ? parts.value : [];

class Conversation {
  readonly #items: Item[] = [];

  readonly #limit: number;

  readonly #sessionId: string;

  readonly #watchers = new Set<Watcher>();

  #sequence = start;

  #state: SessionState = "ready";

  public constructor(sessionId: string, limit: number) {
    this.#sessionId = sessionId;
    this.#limit = limit;
  }

  // Puts a new item after every item so far, made for its place, and gives it.
  public add<Made extends Item>(made: (place: Place) => Made): Made {
    const position = this.#items.length;
    const item = made({ itemId: `item-${position}`, position });

    this.put(item);

    return item;
  }

  // Appends a piece to a text item, sends it at once, and gives the text item as it is now.
  public append(text: Readonly<TextItem>, piece: string): TextItem {
    const grown = { ...text, text: text.text + piece };

    this.#items[grown.position] = grown;
    this.#emit(
      partsWithin(
        textAppendedEvents(
          {
            itemId: grown.itemId,
            sequence: this.#sequence + step,
            sessionId: this.#sessionId,
            text: piece,
          },
          this.#limit,
        ),
      ),
    );

    return grown;
  }

  public attach(watcher: Watcher, attachId: string): void {
    const parts = snapshotParts(
      attachId,
      {
        items: this.#items,
        sequence: this.#sequence,
        sessionId: this.#sessionId,
        state: this.#state,
      },
      this.#limit,
    );

    for (const part of partsWithin(parts)) {
      watcher.send(writeMessage(part));
    }

    this.#watchers.add(watcher);
  }

  public detach(watcher: Watcher): void {
    this.#watchers.delete(watcher);
  }

  // Puts an item at its position: a new one, or a new version of one there.
  public put(item: Item): void {
    this.#items[item.position] = item;
    this.#emit(
      partsWithin(
        itemPutEvents(
          { item, sequence: this.#sequence + step, sessionId: this.#sessionId },
          this.#limit,
        ),
      ),
    );
  }

  public show(state: SessionState): void {
    if (state === this.#state) {
      return;
    }

    this.#state = state;
    this.#emit([
      {
        event: { state, type: "stateChanged" },
        kind: "event",
        sequence: this.#sequence + step,
        sessionId: this.#sessionId,
      },
    ]);
  }

  #emit(events: readonly Event[]): void {
    for (const event of events) {
      const text = writeMessage(event);

      this.#sequence = event.sequence;

      for (const watcher of this.#watchers) {
        watcher.send(text);
      }
    }
  }
}

export { Conversation };

export type { TextItem, Watcher };
