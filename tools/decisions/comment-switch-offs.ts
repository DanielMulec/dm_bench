import path from "node:path";
import { readFile } from "node:fs/promises";
import { runWithoutGitVariables } from "#tools/git-in.ts";

/* The words that switch a check off for a line, a block or a file: the linter, the type check,
   the coverage count, the copy detector, the secret scan and the formatter. */
const directives = [
  "oxlint-disable",
  "eslint-disable",
  "@ts-ignore",
  "@ts-expect-error",
  "@ts-nocheck",
  "v8 ignore",
  "c8 ignore",
  "istanbul ignore",
  "jscpd:ignore",
  "gitleaks:allow",
  "oxfmt-ignore",
  "prettier-ignore",
];

/* A directive counts anywhere in a comment: after //, /*, <!--, a * that opens a line, or #, on
   the same line. From the directive to the end of the comment is kept, so that a comment for
   another rule is another switch-off. The same words in a string after // count too: such a
   string is written in two parts. */
const commentStart = String.raw`(?:\/\/|\/\*|<!--|^\s*\*|#)`;

const directiveInComment = new RegExp(
  String.raw`${commentStart}[^\n]*?(?:${directives.join("|")})[^\n]*`,
  "gmu",
);

const anyDirective = directives.join("|");

/* One directive, up to the next directive, the end of its comment or the end of the line. A line
   can hold several comments, and each directive in it is a switch-off of its own. */
const oneDirective = new RegExp(
  String.raw`(?:${anyDirective})[^\n]*?(?=${anyDirective}|\*\/|-->|$)`,
  "gu",
);

// A reason written after " -- " is not part of the switch-off.
const reasonMark = " -- ";

const once = 1;

const directivesIn = (file: string, text: string): readonly string[] =>
  (text.match(directiveInComment) ?? []).flatMap((comment) =>
    (comment.match(oneDirective) ?? []).map((directive) => {
      const [withoutReason = ""] = directive.split(reasonMark);

      return `${file} comment: ${withoutReason.trim()}`;
    }),
  );

// The same comment twice in a file is two switch-offs, and the list says how many.
const counted = (switchOffs: readonly string[]): readonly string[] =>
  [...new Set(switchOffs)].map((switchOff) => {
    const times = switchOffs.filter((other) => other === switchOff).length;

    return times === once ? switchOff : `${switchOff} (${times} times)`;
  });

// A file that git still lists but that is deleted in the folder holds no comment.
const textOf = async (root: string, file: string): Promise<string> => {
  try {
    return await readFile(path.join(root, file), "utf8");
  } catch {
    return "";
  }
};

/* Every comment in the files git keeps or would keep, as it reads .gitignore. Markdown is prose,
   where these words are named and do nothing. */
const commentSwitchOffs = async (root: string): Promise<readonly string[]> => {
  const listed = await runWithoutGitVariables(root, [
    "git",
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
  ]);

  if (!listed.succeeded) {
    throw new Error(`git could not list the files of ${root}: ${listed.errors}`);
  }

  const files = listed.output.split("\0").filter((file) => file !== "" && !file.endsWith(".md"));

  const found = await Promise.all(
    files.map(async (file) => counted(directivesIn(file, await textOf(root, file)))),
  );

  return found.flat();
};

export { commentSwitchOffs };
