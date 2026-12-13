import { once } from "node:events";
import path from "node:path";
import { referenceNames } from "./reference-clone.ts";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

interface SharedCopies {
  readonly found: boolean;
  readonly report: string;
}

const repositoryRoot = path.join(import.meta.dirname, "..", "..");

const success = 0;

/* Runs the copy detector over our code and the two reference repositories below the given
   folder. Each folder is one argument, and the detector skips a copy inside one argument, so
   what it reports is a block that our code shares with a reference repository. */
const copiesSharedWith = async (referenceRoot: string): Promise<SharedCopies> => {
  const references = referenceNames.map((name) => path.join(referenceRoot, name));
  const command = path.join(repositoryRoot, "node_modules", ".bin", "jscpd");
  const settings = path.join(repositoryRoot, "tools", "own-code", "jscpd.json");

  const child = spawn(
    command,
    [
      "--config",
      settings,
      "--absolute",
      "--no-colors",
      "--skip-isolated",
      references.join("|"),
      "packages",
      "tools",
      ...references,
    ],
    { cwd: repositoryRoot, stdio: ["ignore", "pipe", "inherit"] },
  );

  const report = await text(child.stdout);

  await once(child, "close");

  return { found: child.exitCode !== success, report };
};

export { copiesSharedWith };
