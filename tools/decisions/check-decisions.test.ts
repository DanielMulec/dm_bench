import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execPath } from "node:process";
import path from "node:path";
import { runCommand } from "#tools/run-command.ts";
import { scratchGit } from "#tools/scratch-git.ts";
import { tmpdir } from "node:os";

interface ScratchFile {
  readonly name: string;
  readonly text: string;
}

const repositoryRoot = path.join(import.meta.dirname, "..", "..");

/* The check looks for these words in a comment. The tests build the comments from two parts, so
   that this file holds no switch-off of its own. */
const slashes = "//";

const opening = "/*";

const anyAllowed = "oxlint-disable-next-line typescript/no-explicit-any";

const lineAllowingAny = `${slashes} ${anyAllowed}\nconst a = 1;\n`;

const codeAllowingAny = { name: path.join("src", "a.ts"), text: lineAllowingAny };

const codeAllowingAnyTwice = {
  name: codeAllowingAny.name,
  text: lineAllowingAny + lineAllowingAny,
};

const codeHidingATypeError = {
  name: path.join("src", "b.ts"),
  text: `${slashes} @ts-expect-error: why\n`,
};

const codeAllowingASecretLater = {
  name: path.join("src", "c.ts"),
  text: `const key = "x"; ${slashes} not a secret gitleaks:allow\n`,
};

// Request 1 is in the scratch decisions, request 7 is not.
const grantedRequest = "1";

const unknownRequest = "7";

// Two copy-detector comments on one line, each a switch-off of its own.
const codeWithTwoDirectivesOnALine = {
  name: path.join("src", "d.ts"),
  text: `${opening} jscpd:ignore-start */ ${opening} gitleaks:allow */\n`,
};

const anyAllowedAsRequest = (number: string): readonly string[] => [
  `request ${number}: src/a.ts comment: ${anyAllowed}`,
];

const everyCategory = JSON.stringify({
  correctness: "error",
  nursery: "error",
  pedantic: "error",
  perf: "error",
  restriction: "error",
  style: "error",
  suspicious: "error",
});

// The linter's settings with every category on and one rule named, plus what `more` adds.
const linterWith = (more: string, rules: string): ScratchFile => ({
  name: ".oxlintrc.json",
  text: `{\n  // A comment, as the file allows.\n  ${more}"categories": ${everyCategory},\n  "rules": { ${rules} },\n}\n`,
});

const strictLinter = linterWith("", '"eslint/no-debugger": "error"');

const strictSettings: readonly ScratchFile[] = [
  strictLinter,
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
    'standard: .oxlintrc.json rules: eslint/no-debugger "error"',
    ...ledgerLines,
    "```",
    "",
  ].join("\n"),
});

/* Writes the files into a scratch repository, runs `pnpm check:decisions` on it, and removes it.
   The check reads the files that git keeps, so the folder is a git repository. */
const checkDecisions = async (files: readonly ScratchFile[]): ReturnType<typeof runCommand> => {
  const root = await mkdtemp(path.join(tmpdir(), "dm-bench-check-decisions-"));

  try {
    await scratchGit(root, ["init", "--quiet"]);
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

const withStrictSettings = async (
  ledgerLines: readonly string[],
  code: readonly ScratchFile[],
): ReturnType<typeof runCommand> => {
  const result = await checkDecisions([...strictSettings, decisionsWith(ledgerLines), ...code]);

  return result;
};

describe("the check that a comment switches a check off only with Daniel's decision", () => {
  it("passes when every setting is strict and no comment switches a check off", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings([], []);

    expect(result.errors).toBe("");
    expect(result.succeeded).toBe(true);
  });

  it("refuses a rule switched off in a comment that the decisions do not list", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings([], [codeAllowingAny]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(`src/a.ts comment: ${anyAllowed}`);
  });

  it("refuses a type error hidden by a comment", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings([], [codeHidingATypeError]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("src/b.ts comment: @ts-expect-error: why");
  });

  it("refuses each directive of a line that holds two comments", async () => {
    expect.hasAssertions();

    const ledger = ["request 1: src/d.ts comment: jscpd:ignore-start"];
    const result = await withStrictSettings(ledger, [codeWithTwoDirectivesOnALine]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("Not decided: src/d.ts comment: gitleaks:allow");
  });

  it("refuses a directive that stands later in a comment", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings([], [codeAllowingASecretLater]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("src/c.ts comment: gitleaks:allow");
  });
});

describe("the check that a listed comment names a request of Daniel's", () => {
  it("passes a switch-off that the decisions list with a request Daniel granted", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings(anyAllowedAsRequest(grantedRequest), [codeAllowingAny]);

    expect(result.errors).toBe("");
    expect(result.succeeded).toBe(true);
  });

  it("refuses a listed switch-off whose request is not in the decisions", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings(anyAllowedAsRequest(unknownRequest), [codeAllowingAny]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain("request 7");
  });

  it("counts the same comment twice in a file as two switch-offs", async () => {
    expect.hasAssertions();

    const result = await withStrictSettings(anyAllowedAsRequest(grantedRequest), [
      codeAllowingAnyTwice,
    ]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(`src/a.ts comment: ${anyAllowed} (2 times)`);
  });
});

describe("the check that a setting switches a check off only with Daniel's decision", () => {
  it("refuses a rule switched off in the linter's settings", async () => {
    expect.hasAssertions();

    const linter = linterWith("", '"eslint/no-debugger": "off"');
    const result = await checkDecisions([...settingsWith(linter), decisionsWith([])]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain('.oxlintrc.json rules: eslint/no-debugger "off"');
  });

  it("refuses a rule that is no longer named, because a plugin's rule is on only by its name", async () => {
    expect.hasAssertions();

    const result = await checkDecisions([...settingsWith(linterWith("", "")), decisionsWith([])]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(
      'Listed, but not in the settings or the code any more: .oxlintrc.json rules: eslint/no-debugger "error"',
    );
  });

  it("refuses settings that another file switches off", async () => {
    expect.hasAssertions();

    const linter = linterWith('"extends": ["./loose.json"], ', '"eslint/no-debugger": "error"');
    const result = await checkDecisions([...settingsWith(linter), decisionsWith([])]);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain('.oxlintrc.json extends: ["./loose.json"]');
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
    const result = await withStrictSettings(ledger, []);

    expect(result.succeeded).toBe(false);
    expect(result.errors).toContain(".oxfmtrc.json ignorePatterns: src/**");
  });
});
