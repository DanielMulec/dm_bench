import path from "node:path";
import { readFile } from "node:fs/promises";
import stripJsonComments from "strip-json-comments";
import { z } from "zod";

// A value in a settings file. It is only read and printed, never changed.
type Setting =
  | boolean
  | number
  | string
  | null
  | readonly Setting[]
  | { readonly [key: string]: Setting };

type Entry = readonly [string, Setting];

const setting: z.ZodType<Setting> = z.lazy(() =>
  z.union([
    z.boolean(),
    z.number(),
    z.string(),
    z.null(),
    z.array(setting).readonly(),
    z.record(z.string(), setting).readonly(),
  ]),
);

const table = z.record(z.string(), setting).readonly();

const textList = z.array(z.string()).readonly();

const override = z.object({ files: textList, rules: table.default({}) });

const linterSettings = z.object({
  categories: table.default({}),
  ignorePatterns: textList.default([]),
  options: table.default({}),
  overrides: z.array(override).readonly().default([]),
  rules: table.default({}),
});

const ruleIsOn = "error";

// Oxlint's categories. A category that is missing from the settings is not on as an error.
const categories = [
  "correctness",
  "nursery",
  "pedantic",
  "perf",
  "restriction",
  "style",
  "suspicious",
] as const;

// These files allow comments and a comma after the last entry, which JSON.parse does not.
const readSettings = async (root: string, file: string): Promise<z.infer<typeof table>> => {
  const text = await readFile(path.join(root, file), "utf8");

  return table.parse(JSON.parse(stripJsonComments(text, { trailingCommas: true })));
};

const rulesNotOn = (where: string, rules: z.infer<typeof table>): readonly string[] =>
  Object.entries(rules).flatMap(([rule, value]: Entry) =>
    value === ruleIsOn ? [] : [`.oxlintrc.json ${where}: ${rule} ${JSON.stringify(value)}`],
  );

const categoriesNotOn = (set: z.infer<typeof table>): readonly string[] =>
  categories.flatMap((category) => {
    const value = set[category] ?? "missing";

    return value === ruleIsOn
      ? []
      : [`.oxlintrc.json categories: ${category} ${JSON.stringify(value)}`];
  });

/* In the linter's settings a rule is on when it is "error" or not named. Every other value is
   listed: "off", and a setting of its own, which can make the rule allow more. */
const linterSwitchOffs = async (root: string): Promise<readonly string[]> => {
  const settings = linterSettings.parse(await readSettings(root, ".oxlintrc.json"));

  return [
    ...rulesNotOn("rules", settings.rules),
    ...settings.overrides.flatMap(({ files, rules }) =>
      rulesNotOn(`overrides ${files.join(", ")}`, rules),
    ),
    ...settings.ignorePatterns.map((pattern) => `.oxlintrc.json ignorePatterns: ${pattern}`),
    ...categoriesNotOn(settings.categories),
    ...Object.entries(settings.options).map(
      ([option, value]: Entry) => `.oxlintrc.json options: ${option} ${JSON.stringify(value)}`,
    ),
  ];
};

/* The formatter's, the copy detector's and Knip's settings hold little, and nearly every entry
   leaves something out or sets how much is allowed. So each entry is listed: a list one item
   per line, any other value as it is written. */
const everyEntry = (file: string, settings: z.infer<typeof table>): readonly string[] =>
  Object.entries(settings).flatMap(([key, value]: Entry) => {
    const list = textList.safeParse(value);

    if (key === "$schema") {
      return [];
    }

    return list.success
      ? list.data.map((item) => `${file} ${key}: ${item}`)
      : [`${file} ${key}: ${JSON.stringify(value)}`];
  });

// Every entry in the settings of the checks that switches something off or loosens it.
const settingsSwitchOffs = async (root: string): Promise<readonly string[]> => {
  const others = await Promise.all(
    [".oxfmtrc.json", ".jscpd.json", "knip.jsonc"].map(async (file) =>
      everyEntry(file, await readSettings(root, file)),
    ),
  );

  const linter = await linterSwitchOffs(root);

  return [...linter, ...others.flat()];
};

export { settingsSwitchOffs };
