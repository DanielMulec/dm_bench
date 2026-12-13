import type { NodeVersionVerdict } from "./node-version.ts";
import { compareNodeVersions } from "./node-version.ts";
import { readFile } from "node:fs/promises";
import { versions } from "node:process";
import { z } from "zod";

/* The one place that pins Node is the runtime in the root package.json: pnpm downloads that
   version and runs every script on it. */
const runtimeSchema = z.object({ version: z.string() });

const devEnginesSchema = z.object({ runtime: runtimeSchema });

const manifestSchema = z.object({ devEngines: devEnginesSchema });

/* Compares the Node that runs this process with the pinned one. A command that was started
   without pnpm, for example by an editor, can run on the Mac's own Node. */
const checkRunningNode = async (): Promise<NodeVersionVerdict> => {
  const manifestText = await readFile(new URL("../package.json", import.meta.url), "utf8");
  const manifest = manifestSchema.parse(JSON.parse(manifestText));

  return compareNodeVersions({
    pinned: manifest.devEngines.runtime.version,
    running: versions.node,
  });
};

export { checkRunningNode };
