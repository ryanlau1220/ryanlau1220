import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "agent",
    compatibilityDate: "2025-09-02",
    compatibilityFlags: ["nodejs_compat", "enable_request_signal", "enable_abortsignal_rpc"],
    entrypoint: "src/worker.ts",
    workersDev: false,
    observability: {
      enabled: true,
      logs: {
        invocationLogs: false,
      },
    },
    assets: {
      notFoundHandling: "single-page-application",
    },
    domains: ["agent.ryanlau1220.dev"],
    env: {
      TURNSTILE_SECRET_KEY: bindings.secret(),
      TURNSTILE_SITE_KEY: bindings.text("0x4AAAAAAGXUHwtHA6r8FGKJ"),
      AI_GATEWAY_ID: bindings.text("my-agent"),
      VECTOR_INDEX: bindings.vectorize({
        name: "agent-knowledge",
        dev: {
          remote: true,
        },
      }),
      DIARY_KNOWLEDGE: bindings.worker({
        worker: "diary",
        exportName: "AgentKnowledge",
      }),
      AI: bindings.ai({
        dev: {
          remote: true,
        },
      }),
      CHAT_RATE_LIMITER: bindings.rateLimit({
        namespace: "7301",
        simple: {
          limit: 10,
          period: 60,
        },
      }),
      ASSETS: bindings.assets(),
    },
  },
});
