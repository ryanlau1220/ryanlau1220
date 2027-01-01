import { defineConfig } from "vitest/config";

export default defineConfig({ test: { name: "Agent", include: ["tests/**/*.test.ts"] } });
