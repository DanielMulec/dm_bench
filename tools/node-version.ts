interface NodeVersions {
  readonly pinned: string;
  readonly running: string;
}

type NodeVersionVerdict =
  | { readonly matches: true }
  | { readonly matches: false; readonly message: string };

const majorOf = (version: string): string => version.split(".", 1).join("");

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
export type { NodeVersionVerdict, NodeVersions };
