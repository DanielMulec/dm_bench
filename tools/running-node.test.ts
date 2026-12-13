import { describe, expect, it } from "vitest";
import { checkRunningNode } from "./running-node.ts";
import { execPath } from "node:process";
import path from "node:path";
import { runCommand } from "./run-command.ts";

describe("the check of the Node that runs a command", () => {
  it("accepts the Node that pnpm runs the tests on, which is the pinned one", async () => {
    expect.hasAssertions();

    await expect(checkRunningNode()).resolves.toStrictEqual({ matches: true });
  });

  it("lets the command `pnpm check:node` pass in silence on that Node", async () => {
    expect.hasAssertions();

    const result = await runCommand({
      folder: path.join(import.meta.dirname, ".."),
      parameters: [path.join("tools", "check-node-version.ts")],
      program: execPath,
    });

    expect(result).toStrictEqual({ errors: "", output: "", succeeded: true });
  });
});
