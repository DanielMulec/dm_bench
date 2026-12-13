import path from "node:path";
import { referenceNames } from "./reference-clone.ts";
import { runCommand } from "#tools/run-command.ts";

interface SharedCopies {
  readonly found: boolean;
  readonly report: string;
}

const repositoryRoot = path.join(import.meta.dirname, "..", "..");

/* Runs the copy detector over our repository and the two reference repositories below the
   given folder. Each of the three is one argument, and the detector skips a copy inside one
   argument, so what it reports is a block that our code shares with a reference repository. */
const copiesSharedWith = async (referenceRoot: string): Promise<SharedCopies> => {
  const references = referenceNames.map((name) => path.join(referenceRoot, name));

  const detector = await runCommand({
    folder: repositoryRoot,
    parameters: [
      "--config",
      path.join("tools", "own-code", "jscpd.json"),
      "--absolute",
      "--no-colors",
      "--skip-isolated",
      references.join("|"),
      ".",
      ...references,
    ],
    program: path.join("node_modules", ".bin", "jscpd"),
  });

  return { found: !detector.succeeded, report: `${detector.output}${detector.errors}` };
};

export { copiesSharedWith };
