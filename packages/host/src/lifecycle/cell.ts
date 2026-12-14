/* The form of the Host's two lifecycle tables (docs/host-lifecycle.md is rendered from them).

   A table has three parts. The catalogue names each cell once: what happens, in plain words, the
   phases it may lead to, and the events it may serve, so that one cell can stand in many places.
   The rows say, for every phase and every event, which cell of the catalogue applies. The acts,
   which live with the code that carries them out, give every cell its behaviour. The types below
   make the compiler demand all three: a phase or an event without its cells, a cell in a place it
   does not serve, and a cell without its act do not compile. */

// What a cell leads to: one of the table's phases, or the phase it was taken in.
type Next<Phase extends string> = Phase | "stays";

interface Cell<Event extends string, Phase extends string> {
  readonly events: readonly Event[];
  readonly next: readonly Next<Phase>[];
  readonly says: string;
}

// A phase as the rendering names and explains it.
interface PhaseEntry<Phase extends string> {
  readonly means: string;
  readonly phase: Phase;
}

// An event as the rendering names it, in words a reader of the table knows.
interface EventEntry<Event extends string> {
  readonly event: Event;
  readonly label: string;
}

type Catalogue<Event extends string, Phase extends string> = Readonly<
  Record<string, Cell<Event, Phase>>
>;

// The name of a cell of the catalogue that serves this event.
type CellFor<Cells extends Catalogue<string, string>, Event extends string> = {
  readonly [Name in keyof Cells]: Event extends Cells[Name]["events"][number] ? Name : never;
}[keyof Cells];

// Every phase against every event, each with the name of a cell that serves that event.
type Rows<
  Cells extends Catalogue<string, string>,
  Phase extends string,
  Event extends string,
> = Readonly<Record<Phase, Readonly<{ [On in Event]: CellFor<Cells, On> }>>>;

export type { Catalogue, EventEntry, Next, PhaseEntry, Rows };
