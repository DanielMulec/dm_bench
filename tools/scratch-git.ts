import { runCommand } from "./run-command.ts";

/* Git hands a hook its own repository in these variables. A test can run inside the hook of a
   real commit, so each git command for a scratch repository starts without them. */
const withoutGitVariables = [
  "-u",
  "GIT_DIR",
  "-u",
  "GIT_INDEX_FILE",
  "-u",
  "GIT_WORK_TREE",
  "-u",
  "GIT_PREFIX",
] as const;

const identity = ["-c", "user.name=A test", "-c", "user.email=test@example.invalid"] as const;

// Runs git in a scratch repository of a test, as a person who commits there.
const scratchGit = async (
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

export { scratchGit, withoutGitVariables };
