import { once } from "node:events";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

interface Command {
  readonly folder: string;
  readonly parameters: readonly string[];
  readonly program: string;
  // Milliseconds after which the program is sent SIGTERM, for a program that might never end.
  readonly timeLimit?: number;
}

interface CommandResult {
  readonly errors: string;
  readonly output: string;
  readonly succeeded: boolean;
}

const success = 0;

/* Runs a program to its end and hands back what it wrote. The checks and their tests start
   other programs (git, the copy detector, dependency-cruiser) in this one way. */
const runCommand = async ({
  folder,
  parameters,
  program,
  timeLimit,
}: Command): Promise<CommandResult> => {
  const child = spawn(program, parameters, {
    cwd: folder,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: timeLimit,
  });

  /* The wait for the end is set up with the reads, not after them: a program that cannot be
     started reports so at once, and its error then fails the call instead of going unheard. */
  const [output, errors] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, "close"),
  ]);

  return { errors, output, succeeded: child.exitCode === success };
};

export { runCommand };
