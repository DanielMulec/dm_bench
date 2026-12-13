import { runCommand } from "./run-command.ts";

/* Git hands a hook its own repository in these variables. The checks run inside the hook, and so
   do their tests, so git starts without them and answers for the folder it is given. */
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

// Runs a program without git's variables, in the given folder.
const runWithoutGitVariables = async (
  folder: string,
  parameters: readonly string[],
): ReturnType<typeof runCommand> => {
  const result = await runCommand({
    folder,
    parameters: [...withoutGitVariables, ...parameters],
    program: "env",
  });

  return result;
};

export { runWithoutGitVariables };
