import path from "node:path";
import { readFile } from "node:fs/promises";

interface LedgerLine {
  readonly reason: string;
  readonly switchOff: string;
}

interface Ledger {
  readonly grantedRequests: ReadonlySet<string>;
  readonly lines: readonly LedgerLine[];
}

const decisionsFile = path.join("docs", "rule-decisions.md");

const ledgerHeading = "## Every switch-off, as the check reads it";

const fence = "```";

const reasonEnd = ": ";

/* A request is numbered where it is written out for Daniel: as a list item "1. **", a heading
   "##### 15. " or a bold start "**23. ". */
const requestStart = /^(?:#{5} |\*\*)?\d+\. /gmu;

const notADigit = /\D/gu;

const ledgerLine = (line: string): LedgerLine => {
  const [reason = "", ...rest] = line.split(reasonEnd);

  return { reason, switchOff: rest.join(reasonEnd) };
};

/* Reads the list of switch-offs at the end of docs/rule-decisions.md: the first fenced block
   after its heading, one switch-off per line, each after its reason and a colon. The block's
   first line is the fence's language. */
const readLedger = async (root: string): Promise<Ledger> => {
  const text = await readFile(path.join(root, decisionsFile), "utf8");
  const [, afterHeading = ""] = text.split(ledgerHeading);
  const [, block = ""] = afterHeading.split(fence);
  const [, ...blockLines] = block.split("\n");

  return {
    grantedRequests: new Set(
      (text.match(requestStart) ?? []).map((start) => start.replaceAll(notADigit, "")),
    ),
    lines: blockLines.filter((line) => line.trim() !== "").map((line) => ledgerLine(line)),
  };
};

export { decisionsFile, readLedger };
