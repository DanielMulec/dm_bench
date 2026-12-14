import { describe, expect, it } from "vitest";
import { findingsIn } from "./lint-fixture.ts";

/* Forms of the work that takes time, and of a rejected promise, that the two Host rules once
   missed or refused wrongly; Open Code Review found them (O62 to O64, O66, O77, O78). */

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

  it("accept a timer function named only as a type, and a name like nextTick from another module or as a type", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/host/parts.ts": [
        "export type Timer = typeof setTimeout;",
        'import { nextTick } from "./steps.ts";',
        'import type { nextTick as Later } from "node:process";',
        "export type Step = typeof nextTick;",
        "export type Soon = typeof Later;",
        "",
      ].join("\n"),
    });

    expect(findings).toStrictEqual([]);
  });
});

describe("dm-bench/host-no-throw: a rejected promise written in another form", () => {
  it("refuse globalThis.Promise.reject, also in background/", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/background/forms.ts":
        "export const failed = async (error: Error): Promise<never> => globalThis.Promise.reject(error);\n",
    });

    expect(findings).toStrictEqual([
      "dm-bench(host-no-throw) packages/host/src/background/forms.ts:1",
    ]);
  });
});
