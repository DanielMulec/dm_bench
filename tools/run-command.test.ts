import { describe, expect, it } from "vitest";
import { runCommand } from "./run-command.ts";

describe("running a program", () => {
  it("fails with the reason when the program cannot be started", async () => {
    expect.hasAssertions();

    await expect(
      runCommand({ folder: import.meta.dirname, parameters: [], program: "no-such-program-here" }),
    ).rejects.toThrow("ENOENT");
  });
});
