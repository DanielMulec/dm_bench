import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execPath } from "node:process";
import path from "node:path";
import { runCommand } from "#tools/run-command.ts";
import { tmpdir } from "node:os";
import { z } from "zod";

interface StandIn {
  readonly commit: string;
  readonly file: string;
  readonly name: string;
}

const repositoryRoot = path.join(import.meta.dirname, "..", "..");

const pinSchema = z.object({ commit: z.string() });

const pinsSchema = z.object({ orca: pinSchema, t3code: pinSchema });

const otherCommit = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const readPins = async (): Promise<z.infer<typeof pinsSchema>> => {
  const pinsText = await readFile(path.join(import.meta.dirname, "reference-pins.json"), "utf8");

  return pinsSchema.parse(JSON.parse(pinsText));
};

/* Writes what git needs to name the commit of a clone, and one source file. No git command
   runs here: a test must not write to a repository while git itself runs it from a hook. */
const writeStandIn = async (root: string, { commit, file, name }: StandIn): Promise<void> => {
  const clone = path.join(root, name);

  await mkdir(path.join(clone, ".git", "objects"), { recursive: true });
  await mkdir(path.join(clone, ".git", "refs"), { recursive: true });
  await mkdir(path.join(clone, "src"), { recursive: true });
  await writeFile(path.join(clone, ".git", "HEAD"), `${commit}\n`);
  await writeFile(path.join(clone, "src", "theirs.ts"), file);
};

// Runs the command `pnpm check:own-code` as a developer does, against the given folder.
const checkOwnCode = async (root: string): ReturnType<typeof runCommand> => {
  try {
    return await runCommand({
      folder: repositoryRoot,
      parameters: [path.join("tools", "own-code", "check-own-code.ts"), root],
      program: execPath,
    });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

describe("the command that compares our code with T3 Code and Orca", () => {
  it("fails and says so when the reference repositories are not on the machine", async () => {
    expect.hasAssertions();

    const root = await mkdtemp(path.join(tmpdir(), "dm-bench-check-own-code-"));
    const result = await checkOwnCode(root);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("There is no clone of t3code in the reference folder.");
  });

  it("passes without a note when both clones are at their pinned commits and share nothing with us", async () => {
    expect.hasAssertions();

    const pins = await readPins();
    const root = await mkdtemp(path.join(tmpdir(), "dm-bench-check-own-code-"));

    await writeStandIn(root, {
      commit: pins.t3code.commit,
      file: "export const theirs = 1;\n",
      name: "t3code",
    });
    await writeStandIn(root, {
      commit: pins.orca.commit,
      file: "export const other = 2;\n",
      name: "orca",
    });

    const result = await checkOwnCode(root);

    expect(result).toMatchObject({ errors: "", succeeded: true });
  });

  it("fails on a file of ours in a clone, and names the commit of a clone that is not at its pin", async () => {
    expect.hasAssertions();

    const pins = await readPins();
    const ours = await readFile(path.join(repositoryRoot, "tools", "run-command.ts"), "utf8");
    const root = await mkdtemp(path.join(tmpdir(), "dm-bench-check-own-code-"));

    await writeStandIn(root, { commit: otherCommit, file: ours, name: "t3code" });
    await writeStandIn(root, {
      commit: pins.orca.commit,
      file: "export const other = 2;\n",
      name: "orca",
    });

    const result = await checkOwnCode(root);

    expect(result.succeeded).toBe(false);
    expect(result.output).toContain("tools/run-command.ts");
    expect(result.errors).toContain(`The clone of t3code is at commit ${otherCommit}`);
  });
});
