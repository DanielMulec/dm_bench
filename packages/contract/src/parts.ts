import type { Event, Snapshot } from "./messages.ts";
import type { Item, Slice } from "./items.ts";
import type { MessageLimit } from "./message-limit.ts";
import type { SessionState } from "./session-state.ts";

/* How the Host keeps every message at or below the largest size it allows, whatever that size
   is: a snapshot comes in as many parts as it needs, and an item too large for the room left in
   one message comes as portions. The size of a message is the number of bytes of its text in
   UTF-8. The contract never knows the limit's value; the Host passes it in, checked by
   MessageLimit.read, so that every limit here is at least the smallest one and cutting cannot fail. */

// A Session as the Host holds it at one moment, which a snapshot shows.
interface SessionNow {
  readonly items: readonly Item[];
  readonly sequence: number;
  readonly sessionId: string;
  readonly state: SessionState;
}

// An item the Host puts, and the sequence number of the first event that carries it.
interface ItemPut {
  readonly item: Item;
  readonly sequence: number;
  readonly sessionId: string;
}

// A piece of a streaming answer the Host appends, and the sequence number of its first event.
interface TextAppended {
  readonly itemId: string;
  readonly sequence: number;
  readonly sessionId: string;
  readonly text: string;
}

const encoder = new TextEncoder();

const sizeOf = (text: string): number => encoder.encode(text).byteLength;

// Every part number and sequence number has at most as many digits, so it bounds an envelope.
const largestNumber = Number.MAX_SAFE_INTEGER;

const one = 1;

const nothing = 0;

const quotes = sizeOf('""');

const emptyObject = sizeOf("{}");

const escapedSizes = new Map<string, number>();

// The bytes one character takes inside a JSON string, as JSON.stringify writes it.
const escapedSizeOf = (character: string): number => {
  const size = escapedSizes.get(character) ?? sizeOf(JSON.stringify(character)) - quotes;

  escapedSizes.set(character, size);

  return size;
};

/* Cuts a text into pieces whose size inside a JSON string is at most `firstRoom` for the first
   piece and `room` for each other one. A character is never cut in two. */
const cutText = (text: string, firstRoom: number, room: number): readonly string[] => {
  const pieces: string[] = [];
  let piece = "";
  let left = firstRoom;

  for (const character of text) {
    const size = escapedSizeOf(character);

    if (size > left && piece !== "") {
      pieces.push(piece);
      [piece, left] = ["", room];
    }

    [piece, left] = [piece + character, left - size];
  }

  return [...pieces, piece];
};

// The bytes a portion of this item takes besides its text.
const portionOverheadOf = (item: Item): number =>
  sizeOf(JSON.stringify({ itemId: item.itemId, last: false, portion: largestNumber, text: "" }));

const portionsOf = (item: Item, firstRoom: number, room: number): readonly Slice[] => {
  const overhead = portionOverheadOf(item);
  const pieces = cutText(JSON.stringify(item), firstRoom - overhead, room - overhead);

  return pieces.map((text, index) => ({
    itemId: item.itemId,
    last: index + one === pieces.length,
    portion: index + one,
    text,
  }));
};

const sliceSizeOf = (slice: Slice): number => sizeOf(JSON.stringify(slice));

// The largest character takes six bytes inside a JSON string, as \u0000.
const largestCharacter = 6;

/* Fills snapshot parts with slices, one part after the other. `room` is what an empty part has
   for its slices. */
class PartFiller {
  readonly #done: (readonly Slice[])[] = [];

  readonly #room: number;

  #filling: Slice[] = [];

  #used = nothing;

  public constructor(room: number) {
    this.#room = room;
  }

  public add(slice: Slice): void {
    const size = sliceSizeOf(slice);

    if (size > this.left()) {
      this.finishPart();
    }

    this.#used += this.#filling.length === nothing ? size : size + one;
    this.#filling.push(slice);
  }

  // The item whole where it fits, in a new part if need be, and in portions where it does not.
  public addItem(item: Item): void {
    const whole = { item };

    if (sliceSizeOf(whole) <= this.#room) {
      this.add(whole);

      return;
    }

    if (this.left() - portionOverheadOf(item) < largestCharacter) {
      this.finishPart();
    }

    for (const portion of portionsOf(item, this.left(), this.#room)) {
      this.add(portion);
    }
  }

  public finishPart(): void {
    if (this.#filling.length > nothing) {
      this.#done.push(this.#filling);
      this.#filling = [];
      this.#used = nothing;
    }
  }

  // What is left for one more slice in the part being filled, with its comma.
  public left(): number {
    return this.#filling.length === nothing ? this.#room : this.#room - this.#used - one;
  }

  public parts(): readonly (readonly Slice[])[] {
    this.finishPart();

    return this.#done.length === nothing ? [[]] : this.#done;
  }
}

// The slices of every part of a snapshot, newest item first, for parts with this much room.
const slicesOfParts = (items: readonly Item[], room: number): readonly (readonly Slice[])[] => {
  const filler = new PartFiller(room);

  for (const item of items.toSorted((first, second) => second.position - first.position)) {
    filler.addItem(item);
  }

  return filler.parts();
};

/* The snapshot parts that bring a Client up to date on a Session, each at most `limit.bytes` bytes.
   Items come newest first, so that a Client can draw the end of a conversation first. */
const snapshotParts = (
  attachId: string,
  session: SessionNow,
  limit: MessageLimit,
): readonly Snapshot[] => {
  const { items, sequence, sessionId, state } = session;
  const [id, kind] = [attachId, "snapshot"] as const;

  const largestEmptyPart = {
    id,
    kind,
    last: true,
    part: largestNumber,
    sequence,
    sessionId,
    slices: [],
    state,
  };

  const parts = slicesOfParts(items, limit.bytes - sizeOf(JSON.stringify(largestEmptyPart)));

  return parts.map((slices, index) =>
    index + one === parts.length
      ? { id, kind, last: true, part: index + one, sequence, sessionId, slices, state }
      : { id, kind, last: false, part: index + one, sessionId, slices },
  );
};

/* The itemPut events that carry one item, each at most `limit.bytes` bytes: one event when it fits,
   and otherwise one event for each portion, numbered on from `sequence`. */
const itemPutEvents = (
  { item, sequence, sessionId }: ItemPut,
  limit: MessageLimit,
): readonly Event[] => {
  const envelope = {
    event: { slice: {}, type: "itemPut" },
    kind: "event",
    sequence: largestNumber,
    sessionId,
  };

  const room = limit.bytes - sizeOf(JSON.stringify(envelope)) + emptyObject;
  const whole = { item };
  const slices = sliceSizeOf(whole) <= room ? [whole] : portionsOf(item, room, room);

  return slices.map((slice, index) => ({
    event: { slice, type: "itemPut" },
    kind: "event",
    sequence: sequence + index,
    sessionId,
  }));
};

/* The textAppended events that carry one piece of a streaming answer, each at most `limit`
   bytes: one event when it fits, and otherwise the piece cut into several, numbered on from
   `sequence`, whose texts joined are the piece. */
const textAppendedEvents = (
  { itemId, sequence, sessionId, text }: TextAppended,
  limit: MessageLimit,
): readonly Event[] => {
  const envelope = {
    event: { itemId, text: "", type: "textAppended" },
    kind: "event",
    sequence: largestNumber,
    sessionId,
  };

  const room = limit.bytes - sizeOf(JSON.stringify(envelope));

  return cutText(text, room, room).map((piece, index) => ({
    event: { itemId, text: piece, type: "textAppended" },
    kind: "event",
    sequence: sequence + index,
    sessionId,
  }));
};

export { itemPutEvents, snapshotParts, textAppendedEvents };

export type { ItemPut, SessionNow, TextAppended };
