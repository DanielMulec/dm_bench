import path from "node:path";
import { readFile } from "node:fs/promises";
import { runCommand } from "#tools/run-command.ts";
import { z } from "zod";

// The commit a clone has checked out is `found`. It is empty when the folder holds no clone.
interface CloneState {
  readonly found: string;
  readonly name: string;
  readonly pinned: string;
}

type CloneVerdict =
  | { readonly state: "at the pin" }
  | { readonly state: "at another commit"; readonly note: string }
  | { readonly state: "missing"; readonly note: string };

const referenceNames = ["orca", "t3code"] as const;

const pinSchema = z.object({ commit: z.string(), repository: z.string() });

const pinsSchema = z.object({ orca: pinSchema, t3code: pinSchema });

const judgeClone = ({ found, name, pinned }: CloneState): CloneVerdict => {
  if (found === pinned) {
    return { state: "at the pin" };
  }

  if (found === "") {
    return {
      note: `There is no clone of ${name} in the reference folder. This check needs both reference repositories on the machine; GitHub runs it for every pushed commit that changes code.`,
      state: "missing",
    };
  }

  return {
    note: `The clone of ${name} is at commit ${found}, and tools/own-code/reference-pins.json pins ${pinned}. This run compares with ${found}; GitHub compares with the pinned commit. Whoever pulls the clone moves the pin in the same change.`,
    state: "at another commit",
  };
};

/* Asks git which commit a clone has checked out. The clone's own .git folder is named, so that
   git does not answer for another repository when it runs this from a hook. For a folder that
   is no clone, git prints nothing. */
const commitOf = async (clone: string): Promise<string> => {
  const git = await runCommand({
    folder: import.meta.dirname,
    parameters: ["--git-dir", path.join(clone, ".git"), "rev-parse", "HEAD"],
    program: "git",
  });

  return git.succeeded ? git.output.trim() : "";
};

/* Compares the clones of T3 Code and Orca below the given folder with the commits that
   reference-pins.json pins. The pins are the commits that agents read as prior art. */
const judgeClones = async (referenceRoot: string): Promise<readonly CloneVerdict[]> => {
  const pinsText = await readFile(path.join(import.meta.dirname, "reference-pins.json"), "utf8");
  const pins = pinsSchema.parse(JSON.parse(pinsText));

  const verdicts = referenceNames.map(async (name) => {
    const found = await commitOf(path.join(referenceRoot, name));

    return judgeClone({ found, name, pinned: pins[name].commit });
  });

  return Promise.all(verdicts);
};

export { judgeClones, referenceNames };
