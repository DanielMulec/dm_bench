import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { renderLifecycle } from "./render-lifecycle.ts";

describe("the Host's lifecycle in docs/host-lifecycle.md", () => {
  it("is what the tables in the code render, so that it changes with them", async () => {
    expect.hasAssertions();

    const written = await readFile(
      new URL("../../docs/host-lifecycle.md", import.meta.url),
      "utf8",
    );

    expect(written).toBe(renderLifecycle());
  });
});
