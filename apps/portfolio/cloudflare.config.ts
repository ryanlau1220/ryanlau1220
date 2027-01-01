import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "portfolio",
    compatibilityDate: "2025-09-02",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./src/server.ts",
    observability: {
      enabled: true,
      headSamplingRate: 1,
    },
    env: {
      TURNSTILE_SECRET_KEY: bindings.secret(),
      VISITOR_LOG_RATE_LIMIT_SALT: bindings.secret(),
      CONTACT_TO: bindings.text("liujunhong20@gmail.com"),
      CONTACT_FROM: bindings.text("contact@notifications.ryanlau1220.dev"),
      SITE_URL: bindings.text("https://ryanlau1220.dev"),
      DIARY_URL: bindings.text("https://diary.ryanlau1220.dev"),
      AGENT_URL: bindings.text("https://agent.ryanlau1220.dev"),
      DOCS_URL: bindings.text("https://docs.ryanlau1220.dev"),
      CF_ANALYTICS_TOKEN: bindings.text("97289c376353402a80a5366c9ece5508"),
      TURNSTILE_SITE_KEY: bindings.text("0x4AAAAAAD5OBIUxwrQ_UYo-"),
      VISITOR_LOG_HOSTNAME: bindings.text("ryanlau1220.dev,portfolio.ryanlau1220.workers.dev"),
      VISITOR_LOG_DB: bindings.d1({
        name: "portfolio-visitor-log",
        id: "9f5d850e-4b4c-4ce7-ba99-29450d22f933",
      }),
      CONTACT_EMAIL: bindings.sendEmail({
        destinationAddress: "liujunhong20@gmail.com",
        allowedSenderAddresses: ["contact@notifications.ryanlau1220.dev"],
      }),
      DIARY_KNOWLEDGE: bindings.worker({
        worker: "diary",
        exportName: "PortfolioKnowledge",
      }),
      GUESTBOOK_ROOM: bindings.durableObject({
        worker: "portfolio",
        exportName: "GuestbookRoom",
      }),
      CONTACT_RATE_LIMITER: bindings.rateLimit({
        namespace: "7302",
        simple: {
          limit: 3,
          period: 60,
        },
      }),
      ASSETS: bindings.assets(),
    },
    exports: {
      GuestbookRoom: exports.durableObject({
        storage: "sqlite",
      }),
    },
  },
});
