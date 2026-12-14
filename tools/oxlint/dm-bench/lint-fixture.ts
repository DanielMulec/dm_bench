import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { writeSourceFile, writeSourceTree } from "#tools/source-tree.ts";
import type { SourceTree } from "#tools/source-tree.ts";
import path from "node:path";
import { runCommand } from "#tools/run-command.ts";
import { setting } from "#tools/decisions/settings-switch-offs.ts";
import stripJsonComments from "strip-json-comments";
import { tmpdir } from "node:os";
import { z } from "zod";

const repositoryRoot = path.join(import.meta.dirname, "..", "..", "..");

const oxlint = path.join(repositoryRoot, "node_modules", ".bin", "oxlint");

const plugin = path.join(import.meta.dirname, "index.ts");

const ourRules = "dm-bench/";

const overrideSchema = z.object({
  files: z.array(z.string()).readonly(),
  rules: z.record(z.string(), setting).readonly().default({}),
});

type Override = z.infer<typeof overrideSchema>;

const settingsSchema = z.object({ overrides: z.array(overrideSchema).readonly() });

const labelSchema = z.object({ span: z.object({ line: z.number() }) });

const findingSchema = z.object({
  code: z.string(),
  filename: z.string(),
  labels: z.tuple([labelSchema]).rest(labelSchema).readonly(),
});

type Finding = z.infer<typeof findingSchema>;

const reportSchema = z.object({ diagnostics: z.array(findingSchema).readonly() });

const switchesOnOurRules = ({ rules }: Override): boolean =>
  Object.keys(rules).some((rule) => rule.startsWith(ourRules));

/* The overrides of the repository's own `.oxlintrc.json` that switch on our rules, read anew for
   each tree: a test then holds the places and options that `pnpm check:lint` uses. */
const ourOverrides = async (): Promise<readonly Override[]> => {
  const text = await readFile(path.join(repositoryRoot, ".oxlintrc.json"), "utf8");

  const { overrides } = settingsSchema.parse(
    JSON.parse(stripJsonComments(text, { trailingCommas: true })),
  );

  return overrides.filter((override) => switchesOnOurRules(override));
};

/* Settings with only our plugin's rules on, so that a finding of another rule never hides one of
   ours. Oxlint's correctness rules are on unless switched off. */
const fixtureSettings = async (): Promise<string> => {
  const overrides = await ourOverrides();

  return JSON.stringify({
    categories: { correctness: "off" },
    jsPlugins: [{ name: "dm-bench", specifier: plugin }],
    overrides,
  });
};

const writeTree = async (root: string, tree: SourceTree): Promise<void> => {
  const settings = await fixtureSettings();

  await Promise.all([
    writeSourceTree(root, tree),
    writeSourceFile(path.join(root, ".oxlintrc.json"), settings),
  ]);
};

const lineOf = ({ code, filename, labels: [first] }: Finding): string =>
  `${code} ${filename}:${first.span.line}`;

// Runs Oxlint in the tree and reads its report.
const lint = async (root: string): Promise<readonly Finding[]> => {
  const run = await runCommand({
    folder: root,
    parameters: ["--format", "json", "."],
    program: oxlint,
  });

  // Oxlint writes why it could not lint, such as a plugin it cannot load, as plain text.
  if (!run.output.startsWith("{")) {
    throw new Error(`Oxlint gave no report: ${run.output}${run.errors}`);
  }

  return reportSchema.parse(JSON.parse(run.output)).diagnostics;
};

/* Runs Oxlint with our plugin over the given source tree, as `pnpm check:lint` runs it over the
   repository, and returns what it refuses, one line per finding: the rule, the file and the line. */
const findingsIn = async (tree: SourceTree): Promise<readonly string[]> => {
  const scratch = await mkdtemp(path.join(tmpdir(), "dm-bench-lint-"));
  // Oxlint names the files below the folder it runs in only when its path holds no symbolic link.
  const root = await realpath(scratch);

  try {
    await writeTree(root, tree);

    const findings = await lint(root);

    return findings.map((finding) => lineOf(finding)).toSorted();
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

export { findingsIn };
