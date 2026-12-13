import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { copiesSharedWith } from "./own-code.ts";
import path from "node:path";
import { tmpdir } from "node:os";

// A block that is long enough to count as a copy and that our own code does not hold.
const blockOfTheirs = `
export const describeWeather = (degrees: number, wind: number, rain: boolean): string => {
  const parts: string[] = [];
  if (degrees > 30) parts.push("hot");
  if (degrees < 5) parts.push("cold");
  if (wind > 60) parts.push("stormy");
  if (rain) parts.push("wet");
  if (parts.length === 0) parts.push("mild");
  return parts.join(", ");
};
`;

// Builds a folder that stands for the two reference repositories, with one file in each.
const referencesHolding = async (t3codeFile: string, orcaFile: string): Promise<string> => {
  const root = await mkdtemp(path.join(tmpdir(), "dm-bench-own-code-"));

  await mkdir(path.join(root, "t3code", "src"), { recursive: true });
  await mkdir(path.join(root, "orca", "src"), { recursive: true });
  await writeFile(path.join(root, "t3code", "src", "theirs.ts"), t3codeFile);
  await writeFile(path.join(root, "orca", "src", "theirs.ts"), orcaFile);

  return root;
};

describe("the check that our code holds no block of T3 Code or Orca", () => {
  it("reports a file of ours that a reference repository also holds", async () => {
    expect.hasAssertions();

    const ours = await readFile(new URL("../borders/cruise-fixture.ts", import.meta.url), "utf8");
    const root = await referencesHolding(ours, "export const unrelated = 1;\n");

    const result = await copiesSharedWith(root);

    await rm(root, { force: true, recursive: true });

    expect(result.found).toBe(true);
    expect(result.report).toContain("tools/borders/cruise-fixture.ts");
  });

  it("reports nothing when the reference repositories hold other code", async () => {
    expect.hasAssertions();

    const root = await referencesHolding(
      "export const theirs = 1;\n",
      "export const unrelated = 2;\n",
    );

    const result = await copiesSharedWith(root);

    await rm(root, { force: true, recursive: true });

    expect(result.found).toBe(false);
  });

  it("does not report a block that only the two reference repositories share", async () => {
    expect.hasAssertions();

    const root = await referencesHolding(blockOfTheirs, blockOfTheirs);

    const result = await copiesSharedWith(root);

    await rm(root, { force: true, recursive: true });

    expect(result.found).toBe(false);
  });
});
