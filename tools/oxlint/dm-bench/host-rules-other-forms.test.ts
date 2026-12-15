import { describe, expect, it } from "vitest";
import { findingsIn } from "./lint-fixture.ts";

/* Forms of the work that takes time, and of a rejected promise, that the two Host rules once
   missed or refused wrongly; Open Code Review found them (O62 to O64, O66, O77, and #6 and #15 of
   its run of 15 December). */

const rule = "dm-bench(host-background-work-in-one-place)";

describe("dm-bench/host-background-work-in-one-place: the work written in other forms", () => {
  it("refuse nextTick imported under another name, Promise read by its name as a string, a top-level await using, and an import() of Node's timers written in backquotes", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/forms.ts": [
        'import { nextTick as defer } from "node:process";',
        "export const soon = (fire: () => void): void => {",
        "  defer(fire);",
        "};",
        'export const pair = globalThis["Promise"].withResolvers<string>();',
        "const thing = { async [Symbol.asyncDispose]() {} };",
        "await using held = thing;",
        "export const load = (): Promise<unknown> => import(`node:timers/promises`);",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/sessions/forms.ts:1`,
      `${rule} packages/host/src/sessions/forms.ts:5`,
      `${rule} packages/host/src/sessions/forms.ts:6`,
      `${rule} packages/host/src/sessions/forms.ts:7`,
      `${rule} packages/host/src/sessions/forms.ts:8`,
    ]);
  });
});

describe("dm-bench/host-background-work-in-one-place: a timer function named as a type", () => {
  /* A timer function named as a type starts nothing, but the rule refuses it, as it did before
     d49fe77, which let it through without Daniel's go-ahead (judge 4, OCR #15). The type is written
     out instead, as docs/checks.md says. TypeScript's forms that hold a value and that the
     repository's types refuse (an enum member, `import =`, `export =`) are refused by the rule
     itself as well. */
  it("refuse a timer function or queueMicrotask named as a type, and held by an enum, import = or export =", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/host/as-types.ts": [
        "export type Timer = typeof setTimeout;",
        "export type Handle = ReturnType<typeof setInterval>;",
        "export type Soon = typeof queueMicrotask;",
        "export type Next = typeof globalThis.setImmediate;",
        "",
      ].join("\n"),
      "packages/host/src/host/enum.ts": "export enum Timers { Later = setTimeout }\n",
      "packages/host/src/host/export-assigned.ts": "export = setTimeout;\n",
      "packages/host/src/host/import-equals.ts":
        "import later = globalThis.setTimeout;\nexport const soon = later;\n",
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/host/as-types.ts:1`,
      `${rule} packages/host/src/host/as-types.ts:2`,
      `${rule} packages/host/src/host/as-types.ts:3`,
      `${rule} packages/host/src/host/as-types.ts:4`,
      `${rule} packages/host/src/host/enum.ts:1`,
      `${rule} packages/host/src/host/export-assigned.ts:1`,
      `${rule} packages/host/src/host/import-equals.ts:1`,
    ]);
  });
});

describe("dm-bench/host-background-work-in-one-place: a name written as a string, or imported", () => {
  it("refuse a timer function, nextTick or Promise taken by its name written as a string", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/taken.ts": [
        'export const { "setTimeout": schedule } = globalThis;',
        'export const { "queueMicrotask": soon } = globalThis;',
        'export const { ["setInterval"]: every } = globalThis;',
        "export const { [`setImmediate`]: next } = globalThis;",
        'export const { "nextTick": tick } = process;',
        'export const { "Promise": Pledge } = globalThis;',
        'export const { "then": settled, ...rest } = { rest: 1, then: 2 };',
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      `${rule} packages/host/src/sessions/taken.ts:1`,
      `${rule} packages/host/src/sessions/taken.ts:2`,
      `${rule} packages/host/src/sessions/taken.ts:3`,
      `${rule} packages/host/src/sessions/taken.ts:4`,
      `${rule} packages/host/src/sessions/taken.ts:5`,
      `${rule} packages/host/src/sessions/taken.ts:6`,
    ]);
  });

  it("accept a name like nextTick imported from another module or as a type", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/host/parts.ts": [
        'import { nextTick } from "./steps.ts";',
        'import type { nextTick as Later } from "node:process";',
        "export type Soon = typeof Later;",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([]);
  });
});

describe("dm-bench/host-no-throw: a rejected promise written in another form", () => {
  it("refuse globalThis.Promise.reject, also by names written as strings, and also in background/", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/background/forms.ts": [
        "export const failed = async (error: Error): Promise<never> => globalThis.Promise.reject(error);",
        'export const refused = async (error: Error): Promise<never> => globalThis["Promise"][`reject`](error);',
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([
      "dm-bench(host-no-throw) packages/host/src/background/forms.ts:1",
      "dm-bench(host-no-throw) packages/host/src/background/forms.ts:2",
    ]);
  });
});
