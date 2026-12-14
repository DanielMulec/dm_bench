import { describe, expect, it } from "vitest";
import { findingsIn } from "./lint-fixture.ts";

describe("dm-bench/host-no-throw: a failure of the Host is a typed result", () => {
  it("refuse a throw statement in a Host file", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/sessions/session.ts":
        'export const open = (): void => {\n  throw new Error("No process.");\n};\n',
    });

    expect(findings).toStrictEqual([
      "dm-bench(host-no-throw) packages/host/src/sessions/session.ts:2",
    ]);
  });

  it("refuse a rejected promise made with Promise.reject, also when it is only named, also in background/", async () => {
    expect.hasAssertions();

    const findings = await findingsIn({
      "packages/host/src/background/background.ts":
        'export const fail = async (): Promise<string> => {\n  await Promise.reject(new Error("No."));\n  return "never";\n};\nexport const reject = Promise.reject;\n',
    });

    expect(findings).toStrictEqual([
      "dm-bench(host-no-throw) packages/host/src/background/background.ts:2",
      "dm-bench(host-no-throw) packages/host/src/background/background.ts:5",
    ]);
  });

  it("accept a throw outside the Host's code: in its tests, in the tools, in the contract", async () => {
    expect.hasAssertions();

    const throwing = 'export const fail = (): void => {\n  throw new Error("No.");\n};\n';

    const findings = await findingsIn({
      "packages/contract/src/parse.ts": throwing,
      "packages/host/test/stand-ins/harness.ts": throwing,
      "tools/check.ts": throwing,
    });

    expect(findings).toStrictEqual([]);
  });
});
