import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { runCommand } from "#tools/run-command.ts";
import { scratchGit } from "#tools/scratch-git.ts";
import { tmpdir } from "node:os";

const hooksFolder = path.join(import.meta.dirname, "..", "..", ".githooks");

// Makes a scratch repository that uses our hook, with one staged file.
const repositoryWithStagedFile = async (): Promise<string> => {
  const folder = await mkdtemp(path.join(tmpdir(), "dm-bench-pre-commit-"));

  await scratchGit(folder, ["init", "--quiet"]);
  await scratchGit(folder, ["config", "core.hooksPath", hooksFolder]);
  await writeFile(path.join(folder, "staged.txt"), "staged\n");
  await scratchGit(folder, ["add", "staged.txt"]);

  return folder;
};

const commitIn = async (folder: string): ReturnType<typeof runCommand> => {
  try {
    return await scratchGit(folder, ["commit", "--message", "A commit that the hook must refuse"]);
  } finally {
    await rm(folder, { force: true, recursive: true });
  }
};

describe("the hook that runs before each commit", () => {
  it("refuses a commit while a staged file was changed again and not staged", async () => {
    expect.hasAssertions();

    const folder = await repositoryWithStagedFile();

    await writeFile(path.join(folder, "staged.txt"), "changed after staging\n");

    const commit = await commitIn(folder);

    expect(commit.succeeded).toBe(false);
    expect(commit.errors).toContain(
      "The checks read the files in this folder, and they differ from what is staged.",
    );
  });

  it("refuses a commit while the folder holds a file that git does not know", async () => {
    expect.hasAssertions();

    const folder = await repositoryWithStagedFile();

    await writeFile(path.join(folder, "new.txt"), "not staged\n");

    const commit = await commitIn(folder);

    expect(commit.succeeded).toBe(false);
    expect(commit.errors).toContain("?? new.txt");
  });
});
