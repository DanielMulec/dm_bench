import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/* A small tree of source files that a test of a check writes into a scratch folder and runs the
   check over. A test names its files by their path below the root of the tree, so that it reads
   like the folder it stands for. */
type SourceTree = Readonly<Record<string, string>>;

const writeSourceFile = async (file: string, content: string): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
};

const writeSourceTree = async (root: string, tree: SourceTree): Promise<void> => {
  const sources = Object.entries(tree).map(async ([file, content]: readonly [string, string]) => {
    await writeSourceFile(path.join(root, file), content);
  });

  await Promise.all(sources);
};

export { writeSourceFile, writeSourceTree };

export type { SourceTree };
