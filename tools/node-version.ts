import { readFile } from "node:fs/promises";
import { versions } from "node:process";
import { z } from "zod";

interface NodeVersions {
  readonly pinned: string;
  readonly running: string;
}

type NodeVersionVerdict =
  | { readonly matches: true }
  | { readonly matches: false; readonly message: string };

/* The one place that pins Node is the runtime in the root package.json: pnpm downloads that
   version and runs every script on it. */
const runtimeSchema = z.object({ version: z.string() });

const devEnginesSchema = z.object({ runtime: runtimeSchema });

const manifestSchema = z.object({ devEngines: devEnginesSchema });

const majorOf = (version: string): string => {
  const [major = version] = version.split(".");

  return major;
};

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

/* The Host runs on the Node inside Electron, so development and tests must use the same major
   version. This compares the Node that runs this process with the pinned one. */
const checkRunningNode = async (): Promise<NodeVersionVerdict> => {
  const manifestText = await readFile(new URL("../package.json", import.meta.url), "utf8");
  const manifest = manifestSchema.parse(JSON.parse(manifestText));

  return compareNodeVersions({
    pinned: manifest.devEngines.runtime.version,
    running: versions.node,
  });
};

export { checkRunningNode, compareNodeVersions };
