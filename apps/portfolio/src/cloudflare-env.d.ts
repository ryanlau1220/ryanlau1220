interface GuestbookD1Statement {
  bind(...values: unknown[]): GuestbookD1Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface GuestbookD1Database {
  prepare(query: string): GuestbookD1Statement;
}

declare module "cloudflare:workers" {
  export const env: {
    ASSETS?: { fetch(request: Request | URL | string): Promise<Response> };
    SITE_URL?: string;
    DIARY_URL?: string;
    AGENT_URL?: string;
    DOCS_URL?: string;
    DIARY_KNOWLEDGE?: import("@workspace/knowledge").PortfolioKnowledgeService;
    CF_ANALYTICS_TOKEN?: string;
    VISITOR_LOG_DB?: GuestbookD1Database;
    TURNSTILE_SITE_KEY?: string;
    TURNSTILE_SECRET_KEY?: string;
    VISITOR_LOG_RATE_LIMIT_SALT?: string;
    VISITOR_LOG_HOSTNAME?: string;
    GUESTBOOK_ROOM?: import("@cloudflare/workers-types").DurableObjectNamespace<
      import("./server/guestbook-room").GuestbookRoom
    >;
    CONTACT_EMAIL?: import("@cloudflare/workers-types").SendEmail;
    CONTACT_RATE_LIMITER?: import("@cloudflare/workers-types").RateLimit;
    CONTACT_FROM?: string;
    CONTACT_TO?: string;
  };
  export const DurableObject: typeof import("@cloudflare/workers-types").CloudflareWorkersModule.DurableObject;
}
