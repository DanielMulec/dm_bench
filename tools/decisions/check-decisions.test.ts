import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execPath } from "node:process";
import path from "node:path";
import { runCommand } from "#tools/run-command.ts";
import { tmpdir } from "node:os";

interface ScratchFile {
  readonly name: string;
  readonly text: string;
}

const repositoryRoot = path.join(import.meta.dirname, "..", "..");

/* The check looks for these words after a comment's start. The tests build the comments from
   two parts, so that this file holds no switch-off of its own. */
const slashes = "//";

const anyAllowed = "oxlint-disable-next-line typescript/no-explicit-any";

const codeWithAny = {
  name: path.join("src", "a.ts"),
  text: `${slashes} ${anyAllowed}\nconst a = 1;\n`,
};

const everyCategory = JSON.stringify({
  correctness: "error",
  nursery: "error",
  pedantic: "error",
  perf: "error",
  restriction: "error",
  style: "error",
  suspicious: "error",
});

const strictSettings: readonly ScratchFile[] = [
  {
    name: ".oxlintrc.json",
    text: `{ "categories": ${everyCategory}, "rules": { "eslint/no-debugger": "error" } }\n`,
  },
  { name: ".oxfmtrc.json", text: "{}\n" },
  { name: ".jscpd.json", text: '{ "threshold": 0 }\n' },
  { name: "knip.jsonc", text: "{}\n" },
];

// The strict settings, with one file in the changed form.
const settingsWith = (changed: ScratchFile): readonly ScratchFile[] =>
  strictSettings.map((file) => (file.name === changed.name ? changed : file));

const decisionsWith = (ledgerLines: readonly string[]): ScratchFile => ({
  name: path.join("docs", "rule-decisions.md"),
  text: [
    "# Decisions on rules and checks",
    "",
    "1. **A request that Daniel granted.**",
    "",
    "## Every switch-off, as the check reads it",
    "",
    "```text",
    "standard: .jscpd.json threshold: 0",
    ...ledgerLines,
    "```",
    "",
  ].join("\n"),
});

// Writes the files into a scratch folder, runs `pnpm check:decisions` on it, and removes it.
const checkDecisions = async (files: readonly ScratchFile[]): ReturnType<typeof runCommand> => {
  const root = await mkdtemp(path.join(tmpdir(), "dm-bench-check-decisions-"));

  try {
    await mkdir(path.join(root, "docs"));
    await mkdir(path.join(root, "src"));
    await Promise.all(
      files.map(async (file) => {
        await writeFile(path.join(root, file.name), file.text);
      }),
    );

    return await runCommand({
      folder: repositoryRoot,
      parameters: [path.join("tools", "decisions", "check-decisions.ts"), root],
      program: execPath,
    });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

describe("the check that a comment switches a check off only with Daniel's decision", () => {
  it("passes when every setting is strict and no comment switches a check off", async () => {
    expect.hasAssertions();

    const result = await checkDecisions([...strictSettings, decisionsWith([])]);

    expect(result.errors).toBe("");
    expect(result.succeeded).toBe(true);
  });

  it("refuses a rule switched off in a comment that the decisions do not list", async () => {
    expect.hasAssertions();

    const result = await checkDecisions([...strictSettings, decisionsWith([]), codeWithAny]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(`src/a.ts comment: ${anyAllowed}`);
  });

  it("refuses a type error hidden by a comment", async () => {
    expect.hasAssertions();

    const code = { name: path.join("src", "b.ts"), text: `${slashes} @ts-expect-error: why\n` };
    const result = await checkDecisions([...strictSettings, decisionsWith([]), code]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("src/b.ts comment: @ts-expect-error: why");
  });

  it("passes a switch-off that the decisions list with a request Daniel granted", async () => {
    expect.hasAssertions();

    const ledger = [`request 1: src/a.ts comment: ${anyAllowed}`];
    const result = await checkDecisions([...strictSettings, decisionsWith(ledger), codeWithAny]);

    expect(result.errors).toBe("");
    expect(result.succeeded).toBe(true);
  });

  it("refuses a listed switch-off whose request is not in the decisions", async () => {
    expect.hasAssertions();

    const ledger = [`request 7: src/a.ts comment: ${anyAllowed}`];
    const result = await checkDecisions([...strictSettings, decisionsWith(ledger), codeWithAny]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("request 7");
  });
});

describe("the check that a setting switches a check off only with Daniel's decision", () => {
  it("refuses a rule switched off in the linter's settings", async () => {
    expect.hasAssertions();

    const rules = '"rules": { "eslint/no-debugger": "off" },';
    const text = `{\n  // A comment, as the file allows.\n  "categories": ${everyCategory},\n  ${rules}\n}\n`;
    const linter = { name: ".oxlintrc.json", text };
    const result = await checkDecisions([...settingsWith(linter), decisionsWith([])]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain('.oxlintrc.json rules: eslint/no-debugger "off"');
  });

  it("refuses files left out of a check", async () => {
    expect.hasAssertions();

    const formatter = { name: ".oxfmtrc.json", text: '{ "ignorePatterns": ["src/**"] }\n' };
    const result = await checkDecisions([...settingsWith(formatter), decisionsWith([])]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(".oxfmtrc.json ignorePatterns: src/**");
  });

  it("refuses a listed switch-off that is no longer in the settings or the code", async () => {
    expect.hasAssertions();

    const ledger = ["request 1: .oxfmtrc.json ignorePatterns: src/**"];
    const result = await checkDecisions([...strictSettings, decisionsWith(ledger)]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(".oxfmtrc.json ignorePatterns: src/**");
  });
});
