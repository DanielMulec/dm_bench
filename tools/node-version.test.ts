import { describe, expect, it } from "vitest";
import { compareNodeVersions } from "./node-version.ts";

describe("the check of the running Node version against the pinned one", () => {
  it("refuses a Node of another major version and names both versions", () => {
    const verdict = compareNodeVersions({ pinned: "24.23.0", running: "26.11.1" });

    expect(verdict).toStrictEqual({
      matches: false,
      message:
        "This is Node 26.11.1. DM Bench is developed and tested on Node 24, the major version inside Electron (package.json pins 24.23.0). Run the command through pnpm, which uses the pinned Node.",
    });
  });

  it("accepts another release of the pinned major version", () => {
    const verdict = compareNodeVersions({ pinned: "24.23.0", running: "24.24.0" });

    expect(verdict).toStrictEqual({ matches: true });
  });
});
