import { readFile, readdir } from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";

// Folders that hold no code of ours, or that git does not keep.
const foldersLeftOut = new Set([".git", "coverage", "node_modules"]);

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

/* A directive counts where a comment starts: after //, /*, a * that opens a line, or #. What
   follows it to the end of the comment is kept, so that a comment for another rule is another
   switch-off. */
const commentStart = String.raw`(?:\/\/|\/\*|^\s*\*|#)\s*`;

const directiveInComment = new RegExp(
  String.raw`${commentStart}(?:${directives.join("|")})[^\n]*?\s*(?:\*\/|$)`,
  "gmu",
);

const leadingCommentStart = new RegExp(`^${commentStart}`, "u");

const trailingCommentEnd = /\s*(?:\*\/)?\s*$/u;

// A reason written after " -- " is not part of the switch-off.
const reasonMark = " -- ";

const filesBelow = async (root: string, folder: string): Promise<readonly string[]> => {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true });

  const nested = await Promise.all(
    entries.map(async (entry: Readonly<Dirent>) => {
      const relative = path.posix.join(folder, entry.name);

      if (!entry.isDirectory()) {
        return [relative];
      }

      if (foldersLeftOut.has(entry.name)) {
        return [];
      }

      const below = await filesBelow(root, relative);

      return below;
    }),
  );

  return nested.flat();
};

const directivesIn = (file: string, text: string): readonly string[] =>
  (text.match(directiveInComment) ?? []).map((comment) => {
    const directive = comment.replace(leadingCommentStart, "").replace(trailingCommentEnd, "");
    const [withoutReason = ""] = directive.split(reasonMark);

    return `${file} comment: ${withoutReason.trim()}`;
  });

/* Every comment in the repository that switches a check off. Markdown is prose, where these
   words are named and do nothing. */
const commentSwitchOffs = async (root: string): Promise<readonly string[]> => {
  const everyFile = await filesBelow(root, "");

  const found = await Promise.all(
    everyFile
      .filter((file) => !file.endsWith(".md"))
      .map(async (file) => directivesIn(file, await readFile(path.join(root, file), "utf8"))),
  );

  return found.flat();
};

export { commentSwitchOffs };
