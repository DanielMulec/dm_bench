import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { runCommand } from "#tools/run-command.ts";
import { tmpdir } from "node:os";

const hooksFolder = path.join(import.meta.dirname, "..", "..", ".githooks");

/* Git hands a hook its own repository in these variables. This test can run inside the hook of
   a real commit, so each git command for the scratch repository starts without them. */
const withoutGitVariables = [
  "-u",
  "GIT_DIR",
  "-u",
  "GIT_INDEX_FILE",
  "-u",
  "GIT_WORK_TREE",
  "-u",
  "GIT_PREFIX",
];

const identity = ["-c", "user.name=A test", "-c", "user.email=test@example.invalid"];

const git = async (
  folder: string,
  parameters: readonly string[],
): ReturnType<typeof runCommand> => {
  const result = await runCommand({
    folder,
    parameters: [...withoutGitVariables, "git", ...identity, ...parameters],
    program: "env",
  });

  return result;
};

// Makes a scratch repository that uses our hook, with one staged file.
const repositoryWithStagedFile = async (): Promise<string> => {
  const folder = await mkdtemp(path.join(tmpdir(), "dm-bench-pre-commit-"));

  await git(folder, ["init", "--quiet"]);
  await git(folder, ["config", "core.hooksPath", hooksFolder]);
  await writeFile(path.join(folder, "staged.txt"), "staged\n");
  await git(folder, ["add", "staged.txt"]);

  return folder;
};

const commitIn = async (folder: string): ReturnType<typeof runCommand> => {
  try {
    return await git(folder, ["commit", "--message", "A commit that the hook must refuse"]);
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
