// A test, a suite or a test file, as far as the watch reads it.
interface Task {
  readonly name: string;
  readonly result?: { readonly state: string } | undefined;
  readonly tasks?: readonly Task[];
}

// The part of Vitest's project, which its global setup receives, that the watch reads.
interface Project {
  readonly vitest: { readonly state: { readonly getFiles: () => readonly Task[] } };
}

const none = 0;

const endStates = new Set(["fail", "pass", "skip", "todo"]);

const hasEnded = (task: Task): boolean => endStates.has(task.result?.state ?? "");

// The tasks that have ended in this task and below it.
const endedIn = (task: Task): number =>
  Number(hasEnded(task)) + (task.tasks ?? []).reduce((sum, inner) => sum + endedIn(inner), none);

const endedCount = (project: Project): number =>
  project.vitest.state.getFiles().reduce((sum, file) => sum + endedIn(file), none);

// The test files that have not ended, by their path below the folder Vitest runs in.
const openFiles = (project: Project): readonly string[] =>
  project.vitest.state
    .getFiles()
    .filter((file) => !hasEnded(file))
    .map((file) => file.name);

// True while a file is open, and before any file has reported, when a stuck import can hold it.
const isWaiting = (project: Project): boolean =>
  openFiles(project).length > none || project.vitest.state.getFiles().length === none;

const checksPerLimit = 4;

/* Vitest's own time limit for a test (`testTimeout`) is checked only when the test hands control
   back, so a test that never does so runs on until someone ends the process. This watches the run
   from Vitest's main process, whose event loop such a test does not block. When no test has ended
   for `stallLimit` milliseconds while the run waits for one, it ends the run by an error that
   names the open files; the workers end with it. It returns the function that stops the watching,
   for the end of a global setup. */
const watchForStall = (project: Project, stallLimit: number): (() => void) => {
  let [seen, since] = [Number.NaN, Date.now()];

  const timer = setInterval(() => {
    const ended = endedCount(project);

    if (ended !== seen) {
      [seen, since] = [ended, Date.now()];
    } else if (Date.now() - since > stallLimit && isWaiting(project)) {
      const open = openFiles(project).join(", ") || "a file that has not reported yet";

      throw new Error(
        `No test ended for ${stallLimit} ms, so the run is ended. A test that never hands control back is in: ${open}`,
      );
    }
  }, stallLimit / checksPerLimit);

  timer.unref();

  return () => {
    clearInterval(timer);
  };
};

export type { Project };

export { watchForStall };
