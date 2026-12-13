import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { copiesSharedWith } from "./own-code.ts";
import path from "node:path";
import { tmpdir } from "node:os";

interface ReferenceFiles {
  readonly orca: string;
  readonly t3code: string;
}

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

const fileOfOurs = async (): Promise<string> => {
  const content = await readFile(new URL("../borders/cruise-fixture.ts", import.meta.url), "utf8");

  return content;
};

/* Runs the check against a folder that stands for the two reference repositories. T3 Code holds
   its file twice, because the real repositories repeat many blocks inside themselves, and a
   block of ours must be reported all the same. */
const checkAgainst = async (files: ReferenceFiles): ReturnType<typeof copiesSharedWith> => {
  const root = await mkdtemp(path.join(tmpdir(), "dm-bench-own-code-"));

  await mkdir(path.join(root, "t3code", "src"), { recursive: true });
  await mkdir(path.join(root, "orca", "src"), { recursive: true });
  await writeFile(path.join(root, "t3code", "src", "theirs.ts"), files.t3code);
  await writeFile(path.join(root, "t3code", "src", "theirs-again.ts"), files.t3code);
  await writeFile(path.join(root, "orca", "src", "theirs.ts"), files.orca);

  try {
    return await copiesSharedWith(root);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

describe("the check that our code holds no block of T3 Code or Orca", () => {
  it("reports a file of ours that a reference repository also holds", async () => {
    expect.hasAssertions();

    const result = await checkAgainst({
      orca: "export const unrelated = 1;\n",
      t3code: await fileOfOurs(),
    });

    expect(result.found).toBe(true);
    expect(result.report).toContain("tools/borders/cruise-fixture.ts");
  });

  it("reports a file of ours that both reference repositories hold", async () => {
    expect.hasAssertions();

    const ours = await fileOfOurs();
    const result = await checkAgainst({ orca: ours, t3code: ours });

    expect(result.found).toBe(true);
    expect(result.report).toContain("tools/borders/cruise-fixture.ts");
  });

  it("reports nothing when the reference repositories hold other code", async () => {
    expect.hasAssertions();

    const result = await checkAgainst({
      orca: "export const unrelated = 2;\n",
      t3code: "export const theirs = 1;\n",
    });

    expect(result.found).toBe(false);
  });

  it("does not report a block that only the two reference repositories share", async () => {
    expect.hasAssertions();

    const result = await checkAgainst({ orca: blockOfTheirs, t3code: blockOfTheirs });

    expect(result.found).toBe(false);
  });
});
