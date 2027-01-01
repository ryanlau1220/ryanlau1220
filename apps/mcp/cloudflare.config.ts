import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "mcp",
    compatibilityDate: "2025-09-02",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "src/worker.ts",
    workersDev: false,
    previewUrls: false,
    env: {
      DIARY_KNOWLEDGE: bindings.worker({
        worker: "diary",
        exportName: "AgentKnowledge",
      }),
    },
  },
});
