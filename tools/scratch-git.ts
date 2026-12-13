import type { runCommand } from "./run-command.ts";
import { runWithoutGitVariables } from "./git-in.ts";

const identity = ["-c", "user.name=A test", "-c", "user.email=test@example.invalid"] as const;

// Runs git in a scratch repository of a test, as a person who commits there.
const scratchGit = async (
  folder: string,
  parameters: readonly string[],
): ReturnType<typeof runCommand> => {
  const result = await runWithoutGitVariables(folder, ["git", ...identity, ...parameters]);

  return result;
};

export { scratchGit };
