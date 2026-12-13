import { stderr, stdout } from "node:process";
import { copiesSharedWith } from "./own-code.ts";
import { homedir } from "node:os";
import { judgeClones } from "./reference-clone.ts";
import { parseArgs } from "node:util";
import path from "node:path";

/* The folder that holds the clones of T3 Code and Orca is the first argument. Without one it is
   the place where they are on the Mac that DM Bench is developed on. */
const {
  positionals: [givenRoot],
} = parseArgs({ allowPositionals: true });

const referenceRoot = givenRoot ?? path.join(homedir(), "Projekte", "dm_bench-reference");

const verdicts = await judgeClones(referenceRoot);

for (const verdict of verdicts) {
  if (verdict.state !== "at the pin") {
    stderr.write(`${verdict.note}\n`);
  }
}

if (verdicts.some((verdict) => verdict.state === "missing")) {
  process.exitCode = 1;
} else {
  const copies = await copiesSharedWith(referenceRoot);

  stdout.write(copies.report);

  if (copies.found) {
    stderr.write(
      "Our code shares a block with T3 Code or Orca. No code is taken from them (ADR 0001).\n",
    );
    process.exitCode = 1;
  }
}
