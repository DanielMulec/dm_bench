import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { runCommand } from "./run-command.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { tmpdir } from "node:os";

const vitest = path.join(import.meta.dirname, "..", "node_modules", ".bin", "vitest");

const watchdog = path.join(import.meta.dirname, "test-watchdog.ts");

const stallLimit = 700;

// SIGTERM to the whole run after this, so that a run the watch fails to end does not outlive the test.
const runLimit = 4000;

/* A run of three files: one ends at once, one ends a test every 250 ms for longer than the limit,
   and one never hands control back after it wrote the number of its process. */
const fixture = {
  "loop.spec.ts": [
    'import { writeFileSync } from "node:fs";',
    'it("never ends", () => {',
    '  writeFileSync("worker.pid", String(process.pid));',
    "  for (;;) {}",
    "});",
  ].join("\n"),
  "quick.spec.ts": 'it("ends at once", () => {});',
  "setup.ts": `import { watchForStall } from ${JSON.stringify(watchdog)};\nexport const setup = (project) => watchForStall(project, ${stallLimit});`,
  "slow.spec.ts": ["first", "second", "third", "fourth"]
    .map(
      (test) =>
        `it("${test} ends after 250 ms", () => new Promise((end) => setTimeout(end, 250)));`,
    )
    .join("\n"),
  "vitest.config.mjs":
    'export default { test: { globals: true, globalSetup: ["./setup.ts"], include: ["*.spec.ts"] } };',
};

// Signal 0 delivers nothing; it only asks whether the process exists.
const existenceProbe = 0;

const isRunning = (pid: number): boolean => {
  try {
    return process.kill(pid, existenceProbe);
  } catch {
    return false;
  }
};

const pause = 50;

const tries = 20;

const oneTry = 1;

// Vitest's main process signals its workers as it exits; the signal takes a moment to land.
const hasEnded = async (pid: number, triesLeft: number): Promise<boolean> => {
  if (!isRunning(pid) || triesLeft === oneTry) {
    return !isRunning(pid);
  }

  await sleep(pause);

  return hasEnded(pid, triesLeft - oneTry);
};

// Runs Vitest on the fixture and hands back its result and the number of the stuck worker.
const runFixture = async (): Promise<{
  readonly run: Awaited<ReturnType<typeof runCommand>>;
  readonly worker: number;
}> => {
  const folder = await mkdtemp(path.join(tmpdir(), "dm-bench-watchdog-"));

  try {
    await Promise.all(
      Object.entries(fixture).map(async ([name, content]: readonly [string, string]) => {
        await writeFile(path.join(folder, name), content);
      }),
    );

    const run = await runCommand({
      folder,
      parameters: ["run"],
      program: vitest,
      timeLimit: runLimit,
    });

    return { run, worker: Number(await readFile(path.join(folder, "worker.pid"), "utf8")) };
  } finally {
    await rm(folder, { force: true, recursive: true });
  }
};

describe("the watch over a test run", () => {
  it("ends a run in which no test ended for the limit, names the stuck file, and ends its worker", async () => {
    expect.hasAssertions();

    const { run, worker } = await runFixture();

    expect(run.succeeded).toBe(false);
    expect(run.errors).toContain(`No test ended for ${stallLimit} ms`);
    expect(run.errors).toMatch(/is in: loop\.spec\.ts$/mu);
    await expect(hasEnded(worker, tries)).resolves.toBe(true);
  });
});
