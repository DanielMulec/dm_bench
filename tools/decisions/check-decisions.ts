import { decisionsFile, readLedger } from "./ledger.ts";
import { commentSwitchOffs } from "./comment-switch-offs.ts";
import { parseArgs } from "node:util";
import path from "node:path";
import { settingsSwitchOffs } from "./settings-switch-offs.ts";
import { stderr } from "node:process";

// The repository to check is the first argument. Without one it is the repository of this file.
const {
  positionals: [givenRoot],
} = parseArgs({ allowPositionals: true });

const root = givenRoot ?? path.join(import.meta.dirname, "..", "..");

const ledger = await readLedger(root);

const inSettings = await settingsSwitchOffs(root);

const inComments = await commentSwitchOffs(root);

const found = new Set([...inSettings, ...inComments]);

const listed = new Set(ledger.lines.map((line) => line.switchOff));

/* A reason is "standard" for a setting that CODING_STANDARDS.md itself makes, or "request" and
   the number of a request that Daniel granted. */
const reasonHolds = (reason: string): boolean => {
  const [kind, number = ""] = reason.split(" ");

  return reason === "standard" || (kind === "request" && ledger.grantedRequests.has(number));
};

const noProblem = 0;

const problems = [
  ...[...found].flatMap((switchOff) =>
    listed.has(switchOff) ? [] : [`Not decided: ${switchOff}`],
  ),
  ...[...listed].flatMap((switchOff) =>
    found.has(switchOff)
      ? []
      : [`Listed, but not in the settings or the code any more: ${switchOff}`],
  ),
  ...ledger.lines.flatMap(({ reason, switchOff }) =>
    reasonHolds(reason)
      ? []
      : [`No request of that number in ${decisionsFile}: ${reason}: ${switchOff}`],
  ),
];

if (problems.length > noProblem) {
  stderr.write(`${problems.join("\n")}\n\n`);
  stderr.write(
    `A check is switched off or loosened only after Daniel's yes (CODING_STANDARDS.md, "Asking for a loosening"). After his yes, the switch-off goes into the list at the end of ${decisionsFile}, with the number of its request. A switch-off that is gone leaves the list.\n`,
  );
  process.exitCode = 1;
}
