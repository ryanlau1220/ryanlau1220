import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "Portfolio",
    include: ["tests/unit/**/*.test.ts"],
  },
});
