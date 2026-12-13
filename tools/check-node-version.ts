import { checkRunningNode } from "./node-version.ts";
import { stderr } from "node:process";

const verdict = await checkRunningNode();

if (!verdict.matches) {
  stderr.write(`${verdict.message}\n`);
  process.exitCode = 1;
}
