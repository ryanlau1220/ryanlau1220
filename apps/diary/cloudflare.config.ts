import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "diary",
    compatibilityDate: "2025-09-02",
    compatibilityFlags: ["nodejs_compat", "enable_request_signal", "enable_abortsignal_rpc"],
    entrypoint: "./src/server.ts",
    observability: {
      enabled: true,
      headSamplingRate: 1,
      logs: {
        invocationLogs: false,
      },
    },
    domains: ["diary.ryanlau1220.dev"],
    triggers: [
      triggers.scheduled({
        schedule: "*/5 * * * *",
      }),
    ],
    env: {
      DIARY_ALLOW_PROVIDER_CALLS: bindings.text("true"),
      BETTER_AUTH_SECRET: bindings.secret(),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      OWNER_GITHUB_ID: bindings.secret(),
      SITE_URL: bindings.text("https://diary.ryanlau1220.dev"),
      BETTER_AUTH_URL: bindings.text("https://diary.ryanlau1220.dev"),
      CF_ANALYTICS_TOKEN: bindings.text("0ab5adeef84e4988be00f174b9797ec6"),
      DIARY_DB: bindings.d1({
        name: "diary",
        id: "90d53c65-166c-4c08-84d9-252aa53f3bac",
      }),
      PHOTOS: bindings.r2({
        name: "diary-photos",
      }),
      DIARY_VECTOR: bindings.vectorize({
        name: "diary-knowledge",
      }),
      AI: bindings.ai({}),
      PHOTO_EXTRACTION_RATE_LIMIT: bindings.rateLimit({
        namespace: "7302",
        simple: {
          limit: 5,
          period: 60,
        },
      }),
    },
  },
});
