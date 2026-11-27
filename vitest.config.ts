import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Every test gets its own temporary data folder before anything is imported (tests/setup-env.ts).
    setupFiles: ["tests/setup-env.ts"],
  },
});
