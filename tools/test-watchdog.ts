// A test, a suite or a test file, as far as the watch reads it.
interface Task {
  readonly name: string;
  readonly result?: { readonly state: string } | undefined;
  readonly tasks?: readonly Task[];
}

/* The part of Vitest's project, which its global setup receives, that the watch reads: the test
   files that have reported, and the paths of every file the run was given. */
interface Project {
  readonly vitest: {
    readonly state: {
      readonly getFiles: () => readonly Task[];
      readonly getPaths: () => readonly string[];
    };
  };
}

// What the watch sees of the run at one moment.
interface Moment {
  // Changes whenever a task ends or a file reports, so that both count as progress.
  readonly progress: string;
  // The files that hold the run up, or the paths given to it while no file has reported.
  readonly open: readonly string[];
}

const none = 0;

const endStates = new Set(["fail", "pass", "skip", "todo"]);

const hasEnded = (task: Task): boolean => endStates.has(task.result?.state ?? "");

// The tasks that have ended in this task and below it.
const endedIn = (task: Task): number =>
  Number(hasEnded(task)) + (task.tasks ?? []).reduce((sum, inner) => sum + endedIn(inner), none);

const momentOf = (project: Project): Moment => {
  const { state } = project.vitest;
  const files = state.getFiles();
  const ended = files.reduce((sum, file) => sum + endedIn(file), none);
  const open = files.filter((file) => !hasEnded(file)).map((file) => file.name);

  return {
    open: files.length === none ? state.getPaths() : open,
    progress: `${ended} ended of ${files.length} files`,
  };
};

const checksPerLimit = 4;

/* Vitest's own time limit for a test (`testTimeout`) is checked only when the test hands control
   back, so a test that never does so runs on until someone ends the process. This watches the run
   from Vitest's main process, whose event loop such a test does not block. When nothing has ended
   for `stallLimit` milliseconds while a file is open, it ends the run by an error that names the
   open files; the workers end with it, a process a stuck test started does not. The limit must
   stay above the longest time a single test or hook may take. It returns the function that stops
   the watching, for the end of a global setup. */
const watchForStall = (project: Project, stallLimit: number): (() => void) => {
  let [seen, since] = ["", Date.now()];

  const timer = setInterval(() => {
    const { open, progress } = momentOf(project);

    if (progress !== seen) {
      [seen, since] = [progress, Date.now()];
    } else if (Date.now() - since > stallLimit && open.length > none) {
      throw new Error(
        `No test ended for ${stallLimit} ms, so the run is ended. A test that never hands control back is in: ${open.join(", ")}`,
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
