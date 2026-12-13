import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { z } from "zod";

/** A source tree to check: each key is a path below the tree's root, each value the file's content. */
type SourceTree = Readonly<Record<string, string>>;

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));

const reportSchema = z.object({
  summary: z.object({
    violations: z.array(
      z.object({
        from: z.string(),
        rule: z.object({ name: z.string() }),
        to: z.string(),
      }),
    ),
  }),
});

/** The packages our border rules name, as if they were installed. None of them is installed here. */
const installedPackages = [
  "@anthropic-ai/claude-agent-sdk",
  "@trpc/server",
  "better-sqlite3",
  "effect",
  "electron",
  "react",
  "zod",
  "zustand",
];

const workspacePackages = ["client", "contract", "host"];

const writeSourceFile = async (path: string, content: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
};

const installPackage = async (root: string, name: string): Promise<void> => {
  const folder = join(root, "node_modules", name);

  await writeSourceFile(join(folder, "package.json"), JSON.stringify({ main: "index.js", name }));
  await writeSourceFile(join(folder, "index.js"), "module.exports = {};\n");
};

const linkWorkspacePackage = async (root: string, name: string): Promise<void> => {
  const folder = join(root, "packages", name);
  const manifest = { exports: "./src/index.ts", name: `@dm-bench/${name}` };

  await writeSourceFile(join(folder, "package.json"), JSON.stringify(manifest));
  await mkdir(join(root, "node_modules", "@dm-bench"), { recursive: true });
  await symlink(folder, join(root, "node_modules", "@dm-bench", name));
};

const writeTree = async (root: string, tree: SourceTree): Promise<void> => {
  await Promise.all(installedPackages.map(async (name) => installPackage(root, name)));
  await Promise.all(workspacePackages.map(async (name) => linkWorkspacePackage(root, name)));
  await Promise.all(
    Object.entries(tree).map(async ([path, content]) => writeSourceFile(join(root, path), content)),
  );
};

const cruise = async (root: string): Promise<string> => {
  const command = join(repositoryRoot, "node_modules", ".bin", "depcruise");
  const settings = join(repositoryRoot, ".dependency-cruiser.json");
  const child = spawn(command, ["--config", settings, "--output-type", "json", "packages"], {
    cwd: root,
    stdio: ["ignore", "pipe", "inherit"],
  });
  const output = await text(child.stdout);

  await once(child, "close");

  return output;
};

/**
 * Runs the repository's border rules over the given source tree and returns what they refuse,
 * one line per refusal: the rule, the importing file and what it imports.
 */
const refusalsIn = async (tree: SourceTree): Promise<readonly string[]> => {
  const root = await mkdtemp(join(tmpdir(), "dm-bench-borders-"));

  try {
    await writeTree(root, tree);

    const report = reportSchema.parse(JSON.parse(await cruise(root)));

    return report.summary.violations
      .map(({ from, rule, to }) => `${rule.name}: ${from} -> ${to}`)
      .toSorted();
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

export { refusalsIn };
