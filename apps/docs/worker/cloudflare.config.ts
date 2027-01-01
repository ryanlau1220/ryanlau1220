import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "docs",
    entrypoint: "../src/worker.ts",
    compatibilityDate: "2025-09-02",
    workersDev: false,
    previewUrls: false,
    domains: ["docs.ryanlau1220.dev"],
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/benchmarks/*"],
    },
    env: { BENCHMARKS: bindings.r2({ name: "docs-benchmarks" }), ASSETS: bindings.assets() },
  },
});
