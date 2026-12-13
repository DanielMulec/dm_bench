import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import path from "node:path";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";
import { tmpdir } from "node:os";
import { z } from "zod";

// A source tree to check: each key is a path below the tree's root, each value the file's content.
type SourceTree = Readonly<Record<string, string>>;

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));

const ruleSchema = z.object({ name: z.string() });

const violationSchema = z.object({ from: z.string(), rule: ruleSchema, to: z.string() });

const summarySchema = z.object({ violations: z.array(violationSchema) });

const reportSchema = z.object({ summary: summarySchema });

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

const cruise = async (root: string): Promise<string> => {
  const command = path.join(repositoryRoot, "node_modules", ".bin", "depcruise");
  const settings = path.join(repositoryRoot, ".dependency-cruiser.json");

  const child = spawn(command, ["--config", settings, "--output-type", "json", "packages"], {
    cwd: root,
    stdio: ["ignore", "pipe", "inherit"],
  });

  const output = await text(child.stdout);

  await once(child, "close");

  return output;
};

/* Runs the repository's border rules over the given source tree and returns what they refuse,
   one line per refusal: the rule, the importing file and what it imports. */
const refusalsIn = async (tree: SourceTree): Promise<readonly string[]> => {
  const root = await mkdtemp(path.join(tmpdir(), "dm-bench-borders-"));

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
