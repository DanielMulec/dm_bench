import { firstOf } from "./background/first-of.ts";
import { notConnected } from "./harness/not-connected.ts";
import { once } from "node:events";
import { runProgram } from "./program.ts";

/* Starts the Host as a program of its own. It stops on SIGTERM, on SIGINT, and when its standard
   input ends, which is how it learns that the process that started it has gone. Its exit code
   says whether every Harness process was confirmed ended. */

// The name of what came, once it has come.
const signalled = async (signal: "SIGINT" | "SIGTERM"): Promise<string> => {
  await once(process, signal);

  return signal;
};

const inputEnded = async (): Promise<string> => {
  await once(process.stdin, "end");

  return "the end of the standard input";
};

const serve = async (): Promise<void> => {
  // The input is read only so that its end is noticed.
  process.stdin.resume();

  process.exitCode = await runProgram({
    harness: notConnected,
    stopWhen: firstOf([signalled("SIGTERM"), signalled("SIGINT"), inputEnded()]),
    writeError: (line) => {
      process.stderr.write(`${line}\n`);
    },
    writeOutput: (line) => {
      process.stdout.write(`${line}\n`);
    },
  });

  process.stdin.pause();
};

await serve();
