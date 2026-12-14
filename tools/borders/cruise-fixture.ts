import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { cruise } from "dependency-cruiser";
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { tmpdir } from "node:os";
import { z } from "zod";

// A test names its files by their path below the root of the tree, so that it reads like the folder it stands for.
type SourceTree = Readonly<Record<string, string>>;

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));

const ruleSchema = z.object({ name: z.string() });

const violationSchema = z.object({ from: z.string(), rule: ruleSchema, to: z.string() });

const summarySchema = z.object({ violations: z.array(violationSchema) });

const reportSchema = z.object({ summary: summarySchema });

type Report = z.infer<typeof reportSchema>;

/* The packages a fixture can import as if they were installed. The repository installs none of
   them here; a package a fixture imports without it being in this list counts as not installed. */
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

const writeSourceFile = async (file: string, content: string): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
};

const installPackage = async (root: string, name: string): Promise<void> => {
  const folder = path.join(root, "node_modules", name);

  await writeSourceFile(
    path.join(folder, "package.json"),
    JSON.stringify({ main: "index.js", name }),
  );
  await writeSourceFile(path.join(folder, "index.js"), "module.exports = {};\n");
};

const linkWorkspacePackage = async (root: string, name: string): Promise<void> => {
  const folder = path.join(root, "packages", name);
  const manifest = { exports: "./src/index.ts", name: `@dm-bench/${name}` };

  await writeSourceFile(path.join(folder, "package.json"), JSON.stringify(manifest));
  await mkdir(path.join(root, "node_modules", "@dm-bench"), { recursive: true });
  await symlink(folder, path.join(root, "node_modules", "@dm-bench", name));
};

const writeTree = async (root: string, tree: SourceTree): Promise<void> => {
  const installs = installedPackages.map(async (name) => {
    await installPackage(root, name);
  });

  const links = workspacePackages.map(async (name) => {
    await linkWorkspacePackage(root, name);
  });

  const sources = Object.entries(tree).map(async ([file, content]: readonly [string, string]) => {
    await writeSourceFile(path.join(root, file), content);
  });

  await Promise.all([...installs, ...links, ...sources]);
};

// The repository's own settings, read once for every tree a test cruises.
const settings = extractDepcruiseOptions(path.join(repositoryRoot, ".dependency-cruiser.json"));

/* Cruises the tree in this process, as `pnpm check:borders` does in its own: starting
   dependency-cruiser as a program for each tree took most of a border test's time, enough for a
   test to pass Vitest's 5 seconds on a Mac under load. */
const cruiseTree = async (root: string): Promise<Report> => {
  const result = await cruise(["."], { ...(await settings), baseDir: root });

  return reportSchema.parse(result.output);
};

/* Runs the repository's border rules over the given source tree and returns what they refuse,
   one line per refusal: the rule, the importing file and what it imports. */
const refusalsIn = async (tree: SourceTree): Promise<readonly string[]> => {
  const scratch = await mkdtemp(path.join(tmpdir(), "dm-bench-borders-"));
  // The cruiser names the files below `baseDir` only when its path holds no symbolic link.
  const root = await realpath(scratch);

  try {
    await writeTree(root, tree);

    const report = await cruiseTree(root);

    return report.summary.violations
      .map(({ from, rule, to }) => `${rule.name}: ${from} -> ${to}`)
      .toSorted();
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

export { refusalsIn };
