import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import path from "node:path";
import type { runCommand } from "#tools/run-command.ts";
import { runWithoutGitVariables } from "#tools/git-in.ts";
import { scratchGit } from "#tools/scratch-git.ts";
import { tmpdir } from "node:os";

interface Landing {
  readonly branchOnGitHub: string;
  readonly committed: string;
  readonly landing: Awaited<ReturnType<typeof runCommand>>;
  readonly mainOnGitHub: string;
}

const landScript = path.join(import.meta.dirname, "land.sh");

/* A stand-in for GitHub's command line: it names run 7 for any commit, and the run's checks end
   as the file "verdict" beside it says, 0 for green. */
const standInForGh =
  '#!/bin/sh\ncase "$2" in\n  list) echo 7 ;;\n  watch) exit "$(cat "$(dirname "$0")/verdict")" ;;\nesac\n';

const commitAFile = async (work: string, name: string): Promise<void> => {
  await writeFile(path.join(work, name), `${name}\n`);
  await scratchGit(work, ["add", name]);
  await scratchGit(work, ["commit", "--quiet", "--message", `Add ${name}`]);
};

const revision = async (folder: string, name: string): Promise<string> => {
  const parsed = await scratchGit(folder, ["rev-parse", "--verify", "--quiet", name]);

  return parsed.output.trim();
};

// The script starts the stand-in as a program, so the file must be one that may run.
const runnable = 0o755;

// Writes the stand-in for GitHub's command line, which ends the checks as `verdict` says.
const standInGh = async (root: string, verdict: string): Promise<string> => {
  const gh = path.join(root, "gh");

  await writeFile(gh, standInForGh);
  await chmod(gh, runnable);
  await writeFile(path.join(root, "verdict"), verdict);

  return gh;
};

/* A bare "origin" in place of GitHub, with one commit on `main`, and a second repository that
   pushes to it and has one more commit on the branch `docs/change`. */
const repositories = async (root: string): Promise<readonly [string, string]> => {
  const origin = path.join(root, "origin.git");
  const work = path.join(root, "work");

  await scratchGit(root, ["init", "--quiet", "--bare", origin]);
  await scratchGit(root, ["init", "--quiet", "--initial-branch", "main", work]);
  await scratchGit(work, ["remote", "add", "origin", origin]);
  await commitAFile(work, "first.txt");
  await scratchGit(work, ["push", "--quiet", "origin", "main"]);
  await scratchGit(work, ["switch", "--quiet", "--create", "docs/change"]);
  await commitAFile(work, "second.txt");

  return [origin, work];
};

/* Runs the script behind `pnpm land` with `sh`, as pnpm does, on the branch `docs/change`, with
   the checks ending as `verdict` says. */
const landWithChecks = async (verdict: string): Promise<Landing> => {
  const root = await mkdtemp(path.join(tmpdir(), "dm-bench-land-"));

  try {
    const gh = await standInGh(root, verdict);
    const [origin, work] = await repositories(root);

    const landing = await runWithoutGitVariables(work, [`LAND_GH=${gh}`, "sh", landScript]);

    return {
      branchOnGitHub: await revision(origin, "docs/change"),
      committed: await revision(work, "HEAD"),
      landing,
      mainOnGitHub: await revision(origin, "main"),
    };
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

describe("pnpm land, which brings the newest commit onto main", () => {
  it("pushes the commit to main and deletes its branch when the checks are green", async () => {
    expect.hasAssertions();

    const landed = await landWithChecks("0");

    expect(landed.landing.errors).toBe("");
    expect(landed.mainOnGitHub).toBe(landed.committed);
    expect(landed.branchOnGitHub).toBe("");
  });

  it("leaves main as it was and keeps the branch when a check fails", async () => {
    expect.hasAssertions();

    const landed = await landWithChecks("1");

    expect(landed.landing.succeeded).toBe(false);
    expect(landed.landing.errors).toContain("Nothing was pushed to main.");
    expect(landed.mainOnGitHub).not.toBe(landed.committed);
    expect(landed.branchOnGitHub).toBe(landed.committed);
  });
});
