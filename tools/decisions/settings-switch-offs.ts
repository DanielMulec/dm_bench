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

// An override of the linter's settings, with the files it is for written as its place.
interface PlacedOverride {
  readonly entry: Readonly<Record<string, Setting>>;
  readonly rules: Readonly<Record<string, Setting>>;
  readonly where: string;
}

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

// Every other entry of an override, such as its plugins, is listed by `entriesOf`.
const linterSettings = z.object({
  categories: table.default({}),
  overrides: z.array(table).readonly().default([]),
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

// Lists whose order changes what they do: a later settings file in `extends` wins.
const orderedKeys = new Set(["extends"]);

// Keys whose entries are listed one by one, or that are not settings at all.
const keysOfTheirOwn = new Set(["$schema", "categories", "files", "overrides", "rules"]);

// These files allow comments and a comma after the last entry, which JSON.parse does not.
const readSettings = async (root: string, file: string): Promise<z.infer<typeof table>> => {
  const text = await readFile(path.join(root, file), "utf8");

  return table.parse(JSON.parse(stripJsonComments(text, { trailingCommas: true })));
};

/* Lists the entries of a settings object as "<where>: <key>: <value>", a list one item per line,
   except a list whose order counts, which is one line. Removing an item, such as a plugin or a
   left-out folder, then changes the list too. */
const entriesOf = (where: string, settings: z.infer<typeof table>): readonly string[] =>
  Object.entries(settings).flatMap(([key, value]: Entry) => {
    const list = textList.safeParse(value);

    if (keysOfTheirOwn.has(key)) {
      return [];
    }

    return list.success && !orderedKeys.has(key)
      ? list.data.map((item) => `${where} ${key}: ${item}`)
      : [`${where} ${key}: ${JSON.stringify(value)}`];
  });

/* Every rule named in the linter's settings is listed, also one that is "error": the rules of
   the anti-slop and sonarjs plugins are on only because they are named, so removing one is a
   switch-off too. */
const rulesOf = (where: string, rules: z.infer<typeof table>): readonly string[] =>
  Object.entries(rules).map(([rule, value]: Entry) => `${where}: ${rule} ${JSON.stringify(value)}`);

const categoriesNotOn = (set: z.infer<typeof table>): readonly string[] =>
  categories.flatMap((category) => {
    const value = set[category] ?? "missing";

    return value === ruleIsOn
      ? []
      : [`.oxlintrc.json categories: ${category} ${JSON.stringify(value)}`];
  });

/* The linter's settings: every rule, every override, each category that is not on as an error,
   and every other entry, such as the plugins, the left-out files, the options or an `extends`. */
const linterSwitchOffs = async (root: string): Promise<readonly string[]> => {
  const settings = await readSettings(root, ".oxlintrc.json");
  const { overrides, rules, categories: set } = linterSettings.parse(settings);

  const placed = overrides.map((entry): PlacedOverride => {
    const { files, rules: itsRules } = override.parse(entry);

    return { entry, rules: itsRules, where: `.oxlintrc.json overrides ${files.join(", ")}` };
  });

  return [
    ...rulesOf(".oxlintrc.json rules", rules),
    ...placed.flatMap(({ where, rules: itsRules }) => rulesOf(where, itsRules)),
    ...placed.flatMap(({ where, entry }) => entriesOf(where, entry)),
    ...categoriesNotOn(set),
    ...entriesOf(".oxlintrc.json", settings),
  ];
};

/* The linter's settings as above, and every entry of the formatter's, the copy detector's and
   Knip's settings: they hold little, and nearly every entry leaves something out or sets how much
   is allowed. */
const settingsSwitchOffs = async (root: string): Promise<readonly string[]> => {
  const others = await Promise.all(
    [".oxfmtrc.json", ".jscpd.json", "knip.jsonc"].map(async (file) =>
      entriesOf(file, await readSettings(root, file)),
    ),
  );

  const linter = await linterSwitchOffs(root);

  return [...linter, ...others.flat()];
};

export { setting, settingsSwitchOffs };
