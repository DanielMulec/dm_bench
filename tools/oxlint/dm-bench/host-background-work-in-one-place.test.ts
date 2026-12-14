import { describe, expect, it } from "vitest";
import { findingsIn } from "./lint-fixture.ts";

const rule = "dm-bench(host-background-work-in-one-place)";

describe("dm-bench/host-background-work-in-one-place: outside background/, nothing runs code later", () => {
  it("refuse the timer functions in a Host file outside background/", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/session.ts": [
        "export const later = (fire: () => void): void => {",
        "  setTimeout(fire, 1);",
        "  setInterval(fire, 1);",
        "  setImmediate(fire);",
        "};",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/sessions/session.ts:2`,
      `${rule} packages/host/src/sessions/session.ts:3`,
      `${rule} packages/host/src/sessions/session.ts:4`,
    ]);
  });

  it("refuse process.nextTick, queueMicrotask, and a timer read by its name as a string", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/host/host.ts": [
        "export const soon = (fire: () => void): void => {",
        "  process.nextTick(fire);",
        "  queueMicrotask(fire);",
        '  globalThis["setTimeout"](fire, 1);',
        "};",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/host/host.ts:2`,
      `${rule} packages/host/src/host/host.ts:3`,
      `${rule} packages/host/src/host/host.ts:4`,
    ]);
  });
});

describe("dm-bench/host-background-work-in-one-place: outside background/, no promise is made or combined", () => {
  it("refuse Promise as a value: made, with its resolvers, combined, compared, or cast", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/requests.ts": [
        "export const made = new Promise<void>(() => {});",
        "export const pair = Promise.withResolvers<string>();",
        "export const all = (works: readonly Promise<void>[]): Promise<void[]> => Promise.all(works);",
        "export const isOne = (value: object): boolean => value instanceof Promise;",
        "export const named = (Promise as PromiseConstructor) satisfies object;",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/sessions/requests.ts:1`,
      `${rule} packages/host/src/sessions/requests.ts:2`,
      `${rule} packages/host/src/sessions/requests.ts:3`,
      `${rule} packages/host/src/sessions/requests.ts:4`,
      `${rule} packages/host/src/sessions/requests.ts:5`,
    ]);
  });

  it("accept Promise as a type, which only says what a function hands on", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/host/parts.ts": [
        "export interface Stopping { readonly report: Readonly<Promise<string>> }",
        "export type Maker = typeof Promise;",
        "export const handOn = (stopping: Stopping): Promise<string> => stopping.report;",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([]);
  });
});

describe("dm-bench/host-background-work-in-one-place: outside background/, no timers are imported and nothing runs when a promise settles", () => {
  it("refuse an import or re-export of Node's timers, also of their promises, once for each", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/connections/connection.ts": [
        'import { setTimeout as pause } from "node:timers/promises";',
        'import timers from "node:timers";',
        "export const wait = pause;",
        "export const clock = timers;",
        'export const load = (): Promise<unknown> => import("timers");',
        'export { setInterval } from "node:timers";',
        'export * from "timers/promises";',
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/connections/connection.ts:1`,
      `${rule} packages/host/src/connections/connection.ts:2`,
      `${rule} packages/host/src/connections/connection.ts:5`,
      `${rule} packages/host/src/connections/connection.ts:6`,
      `${rule} packages/host/src/connections/connection.ts:7`,
    ]);
  });

  it("refuse then, catch and finally, which run code when a promise settles", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/open-process.ts": [
        "export const onDone = (work: Promise<string>, use: (text: string) => void): void => {",
        "  work.then(use, use);",
        "  work.catch(use);",
        "  work.finally(() => {});",
        "};",
        'export const settle = (work: Promise<string>): unknown => work["then"];',
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/sessions/open-process.ts:2`,
      `${rule} packages/host/src/sessions/open-process.ts:3`,
      `${rule} packages/host/src/sessions/open-process.ts:4`,
      `${rule} packages/host/src/sessions/open-process.ts:6`,
    ]);
  });
});

describe("dm-bench/host-background-work-in-one-place: outside background/ and the edges, nothing waits", () => {
  it("refuse async and await in a Host file that is neither background/ nor an edge that awaits", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/session.ts": [
        "export const wait = async (work: Promise<string>): Promise<string> => {",
        "  const text = await work;",
        "  return text;",
        "};",
        "export async function each(items: AsyncIterable<string>, use: (item: string) => void): Promise<void> {",
        "  for await (const item of items) {",
        "    use(item);",
        "  }",
        "}",
        "export class Reader { public async read(): Promise<void> {} }",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/sessions/session.ts:1`,
      `${rule} packages/host/src/sessions/session.ts:10`,
      `${rule} packages/host/src/sessions/session.ts:2`,
      `${rule} packages/host/src/sessions/session.ts:5`,
      `${rule} packages/host/src/sessions/session.ts:6`,
    ]);
  });
});

const awaiting = [
  "export const wait = async (work: Promise<string>): Promise<string> => {",
  "  const text = await work;",
  "  return text;",
  "};",
  "",
].join("\n");

const everyKindOfBackgroundWork = [
  'import { setTimeout as pause } from "node:timers/promises";',
  "export const later = (fire: () => void): void => {",
  "  setTimeout(fire, 1);",
  "  queueMicrotask(fire);",
  "  process.nextTick(fire);",
  "};",
  "export const pending = (): PromiseWithResolvers<string> => Promise.withResolvers<string>();",
  "export const first = async (works: readonly Promise<string>[]): Promise<string> => {",
  "  const won = await Promise.race(works);",
  "  return won;",
  "};",
  "export const report = (work: Promise<string>, use: (text: string) => void): void => {",
  "  work.then(use).catch(use).finally(() => {});",
  "};",
  "export const wait = pause;",
  "",
].join("\n");

describe("dm-bench/host-background-work-in-one-place: background/ owns the work, and the edges await it", () => {
  it("accept async and await in the edges that await: start.ts, main.ts, program.ts and harness/", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/harness/guard.ts": awaiting,
      "packages/host/src/main.ts": awaiting,
      "packages/host/src/program.ts": awaiting,
      "packages/host/src/start.ts": awaiting,
    });

    expect(findings).toStrictEqual([]);
  });

  it("refuse in an edge that awaits everything else of the work that takes time", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({ "packages/host/src/start.ts": everyKindOfBackgroundWork });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/start.ts:1`,
      `${rule} packages/host/src/start.ts:13`,
      `${rule} packages/host/src/start.ts:13`,
      `${rule} packages/host/src/start.ts:13`,
      `${rule} packages/host/src/start.ts:3`,
      `${rule} packages/host/src/start.ts:4`,
      `${rule} packages/host/src/start.ts:5`,
      `${rule} packages/host/src/start.ts:7`,
      `${rule} packages/host/src/start.ts:9`,
    ]);
  });

  it("accept every kind of work that takes time in background/, which owns it", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/background/background.ts": everyKindOfBackgroundWork,
      "packages/host/src/background/timers.ts": awaiting,
    });

    expect(findings).toStrictEqual([]);
  });

  it("accept every kind of it outside the Host's code: in its tests, in the tools, in the contract", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/contract/src/wait.ts": everyKindOfBackgroundWork,
      "packages/host/test/stand-ins/harness.ts": everyKindOfBackgroundWork,
      "tools/run.ts": everyKindOfBackgroundWork,
    });

    expect(findings).toStrictEqual([]);
  });
});
