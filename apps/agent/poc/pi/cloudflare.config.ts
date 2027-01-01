import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "agent-pi-poc",
    compatibilityDate: "2025-09-02",
    compatibilityFlags: ["nodejs_compat", "enable_request_signal", "enable_abortsignal_rpc"],
    entrypoint: "worker.ts",
    workersDev: false,
    previewUrls: false,
    env: {
      POC_TIMEOUT_MS: bindings.text("35000"),
      AI: bindings.ai({
        dev: {
          remote: true,
        },
      }),
    },
  },
});
