interface NodeVersions {
  readonly pinned: string;
  readonly running: string;
}

type NodeVersionVerdict =
  | { readonly matches: true }
  | { readonly matches: false; readonly message: string };

const majorOf = (version: string): string => {
  const [major = version] = version.split(".");

  return major;
};

/* The Host runs on the Node inside Electron, so development and tests must use the same major
   version. A newer release of that major version is accepted: Electron moves within it too. */
const compareNodeVersions = ({ pinned, running }: NodeVersions): NodeVersionVerdict => {
  const pinnedMajor = majorOf(pinned);

  if (majorOf(running) === pinnedMajor) {
    return { matches: true };
  }

  return {
    matches: false,
    message: `This is Node ${running}. DM Bench is developed and tested on Node ${pinnedMajor}, the major version inside Electron (package.json pins ${pinned}). Run the command through pnpm, which uses the pinned Node.`,
  };
};

export { compareNodeVersions };

export type { NodeVersionVerdict };
