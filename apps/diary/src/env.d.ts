/// <reference types="vite/client" />

declare namespace Cloudflare {
  interface Env {
    AI?: Ai;
    PHOTO_EXTRACTION_RATE_LIMIT?: RateLimit;
  }
}
