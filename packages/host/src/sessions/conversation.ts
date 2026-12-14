import type { Event, Item, MessageLimit, SessionState } from "@dm-bench/contract";
import { itemPutEvents, snapshotParts, textAppendedEvents, writeMessage } from "@dm-bench/contract";

/* What a Session holds for its Clients: its items in the order of their positions, the number of
   its last event, the state it shows, and the connections attached to it. Every change goes to
   every attached connection as events within the message limit, numbered without gap. Attaching
   sends the snapshot and attaches the connection in one step, so that no event falls between.

   A change is written first and held only then: its events are made into the texts of their
   frames before the Session holds it. A change that cannot be written is never held, so that
   no item, whatever it holds, can keep a later snapshot from being written. */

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

// The text of an event's frame, and its sequence number.
interface Frame {
  readonly sequence: number;
  readonly text: string;
}

const framesOf = (events: readonly Event[]): readonly Frame[] =>
  events.map((event) => ({ sequence: event.sequence, text: writeMessage(event) }));

class Conversation {
  readonly #items: Item[] = [];

  readonly #limit: MessageLimit;

  readonly #sessionId: string;

  readonly #watchers = new Set<Watcher>();

  #sequence = start;

  #state: SessionState = "ready";

  public constructor(sessionId: string, limit: MessageLimit) {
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

    const frames = framesOf(
      textAppendedEvents(
        {
          itemId: grown.itemId,
          sequence: this.#sequence + step,
          sessionId: this.#sessionId,
          text: piece,
        },
        this.#limit,
      ),
    );

    this.#items[grown.position] = grown;
    this.#send(frames);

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

    for (const part of parts) {
      watcher.send(writeMessage(part));
    }

    this.#watchers.add(watcher);
  }

  public detach(watcher: Watcher): void {
    this.#watchers.delete(watcher);
  }

  // Puts an item at its position: a new one, or a new version of one there.
  public put(item: Item): void {
    const frames = framesOf(
      itemPutEvents(
        { item, sequence: this.#sequence + step, sessionId: this.#sessionId },
        this.#limit,
      ),
    );

    this.#items[item.position] = item;
    this.#send(frames);
  }

  public show(state: SessionState): void {
    if (state === this.#state) {
      return;
    }

    const frames = framesOf([
      {
        event: { state, type: "stateChanged" },
        kind: "event",
        sequence: this.#sequence + step,
        sessionId: this.#sessionId,
      },
    ]);

    this.#state = state;
    this.#send(frames);
  }

  // Sends the frames of a change to every attached connection; the last one's number is the Session's.
  #send(frames: readonly Frame[]): void {
    for (const { sequence, text } of frames) {
      this.#sequence = sequence;

      for (const watcher of this.#watchers) {
        watcher.send(text);
      }
    }
  }
}

export { Conversation };

export type { TextItem, Watcher };
