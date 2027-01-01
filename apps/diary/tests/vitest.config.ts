import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "Diary",
    include: ["tests/unit/**/*.test.ts"],
  },
});
