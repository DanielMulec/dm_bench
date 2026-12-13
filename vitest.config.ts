import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      enabled: true,
      include: ["packages/host/src/**"],
      provider: "v8",
      reporter: ["text-summary"],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
    },
    globalSetup: ["tools/vitest-global-setup.ts"],
    include: ["tools/**/*.test.ts", "packages/*/src/**/*.test.ts", "packages/*/test/**/*.test.ts"],
  },
});
