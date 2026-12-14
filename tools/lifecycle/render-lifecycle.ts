import type { Catalogue, EventEntry, Next, PhaseEntry } from "#host-lifecycle/cell.ts";
import { clientStates, sessionEvents, sessionPhases } from "#host-lifecycle/session-phases.ts";
import { hostEvents, hostPhases } from "#host-lifecycle/host-phases.ts";
import { hostCells } from "#host-lifecycle/host-cells.ts";
import { hostRows } from "#host-lifecycle/host-rows.ts";
import { sessionCells } from "#host-lifecycle/session-cells.ts";
import { sessionRows } from "#host-lifecycle/session-rows.ts";

/* Renders the Host's two lifecycle tables into Markdown that reads on a phone: no wide table, one
   section per phase with one line per cell. Events whose cell is the same in every phase are said
   once, and events that share a cell in one phase share its line. */

// A phase, and for a Session's phase the state a Client is shown in it.
interface PhaseShown extends PhaseEntry<string> {
  readonly clientSees?: string;
}

interface Table {
  readonly cells: Catalogue<string, string>;
  readonly events: readonly EventEntry<string>[];
  readonly phases: readonly PhaseShown[];
  readonly rows: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

// A table, and how the headings name what it is the table of.
interface Named {
  readonly of: string;
  readonly title: string;
}

// One line of a section: the labels of the events it answers, and the name of their cell.
interface Line {
  readonly cell: string;
  readonly labels: readonly string[];
}

const missing = "(missing)";

const oneChoice = 1;

const none = 0;

const cellOf = (table: Table, phase: string, event: string): string =>
  table.rows[phase]?.[event] ?? missing;

// "Leads to running, ready or the same phase.", or "The phase stays." when it leads nowhere.
const leadsTo = (next: readonly Next<string>[]): string => {
  const named = next.flatMap((each) => (each === "stays" ? [] : [`**${each}**`]));

  if (named.length < oneChoice) {
    return "The phase stays.";
  }

  const choices = next.includes("stays") ? [...named, "the same phase"] : named;
  const last = choices.slice(-oneChoice).join("");

  return choices.length === oneChoice
    ? `Leads to ${last}.`
    : `Leads to ${choices.slice(none, -oneChoice).join(", ")} or ${last}.`;
};

const lineText = (table: Table, { cell, labels }: Line): string => {
  const found = table.cells[cell];
  const says = found ? `${found.says} ${leadsTo(found.next)}` : missing;

  return `- **${labels.join("; ")}.** ${says} (\`${cell}\`)`;
};

// The events whose cell is the same in every phase.
const sameEverywhere = (table: Table): readonly string[] =>
  table.events.flatMap(({ event }) =>
    new Set(table.phases.map(({ phase }) => cellOf(table, phase, event))).size === oneChoice
      ? [event]
      : [],
  );

// The lines of one phase, one for each cell, in the order of the events.
const linesOf = (table: Table, phase: string, skipped: readonly string[]): readonly Line[] => {
  const byCell = new Map<string, readonly string[]>();

  for (const { event, label } of table.events) {
    if (!skipped.includes(event)) {
      const cell = cellOf(table, phase, event);

      byCell.set(cell, [...(byCell.get(cell) ?? []), label]);
    }
  }

  return [...byCell].map(([cell, labels]: readonly [string, readonly string[]]) => ({
    cell,
    labels,
  }));
};

const phaseLine = ({ clientSees = "", means, phase }: PhaseShown): string =>
  clientSees === ""
    ? `- **${phase}**: ${means}`
    : `- **${phase}** (a Client sees ${clientSees}): ${means}`;

const renderTable = (table: Table, { of, title }: Named): readonly string[] => {
  const everywhere = sameEverywhere(table);
  const [first] = table.phases;

  const shared = table.events.flatMap(({ event, label }) =>
    everywhere.includes(event)
      ? [lineText(table, { cell: cellOf(table, first?.phase ?? missing, event), labels: [label] })]
      : [],
  );

  return [
    `## The phases of ${of}`,
    "",
    ...table.phases.map((entry) => phaseLine(entry)),
    "",
    ...(shared.length > none ? [`## ${title}, in every phase`, "", ...shared, ""] : []),
    ...table.phases.flatMap(({ phase }) => [
      `## ${title}, in the phase ${phase}`,
      "",
      ...linesOf(table, phase, everywhere).map((line) => lineText(table, line)),
      "",
    ]),
  ];
};

const introduction = [
  "# The Host's lifecycle",
  "",
  "Written by `pnpm lifecycle` from `packages/host/src/lifecycle/`. A test fails when this file differs from what that command writes, so do not edit it by hand: change the tables and run the command.",
  "",
  "The Host handles one event at a time, and handling an event never waits. For every phase of the Host and of a Session, and for every event that can reach it, from a Client, from the Harness or from the Host itself, the tables below say what happens. A phase is a state as the Host holds it; what a Client is shown of a Session is the state named beside each phase. The name in parentheses at the end of a line is the cell's name in the code.",
  "",
  "## The four outcomes of a stop",
  "",
  "- **A turn is interrupted, and the Session is ready for a prompt:** stopping, then ready.",
  "- **A process is closing:** closing.",
  "- **A process is confirmed ended:** closing, then noProcess.",
  "- **A stop failed, or its limit passed:** interruptNotConfirmed or closeNotConfirmed; a Client sees stopNotConfirmed. The Host never reports an end that is not confirmed as a stop that worked, and the Host's own code never kills the process.",
  "",
  "## What no cell covers",
  "",
  "- **A Host that dies** (a crash, or SIGKILL) runs no cell. What then happens to the Harness's processes is for the process model of the Harness module (ticket 4 or later).",
  "",
];

const renderLifecycle = (): string =>
  [
    ...introduction,
    "# A Session",
    "",
    ...renderTable(
      {
        cells: sessionCells,
        events: sessionEvents,
        phases: sessionPhases.map(({ means, phase }) => ({
          clientSees: clientStates[phase],
          means,
          phase,
        })),
        rows: sessionRows,
      },
      { of: "a Session", title: "A Session" },
    ),
    "# The Host",
    "",
    ...renderTable(
      { cells: hostCells, events: hostEvents, phases: hostPhases, rows: hostRows },
      { of: "the Host", title: "The Host" },
    ),
  ].join("\n");

export { renderLifecycle };
