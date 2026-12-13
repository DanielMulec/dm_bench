import { checkRunningNode } from "./running-node.ts";

// Vitest runs this once before any test. It stops the run on a Node of another major version.
const setup = async (): Promise<void> => {
  const verdict = await checkRunningNode();

  if (!verdict.matches) {
    throw new Error(verdict.message);
  }
};

export { setup };
