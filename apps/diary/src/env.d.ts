/// <reference types="vite/client" />

declare namespace Cloudflare {
  interface Env {
    AI?: Ai;
    DIARY_VECTOR?: VectorizeIndex;
    PHOTO_EXTRACTION_RATE_LIMIT?: RateLimit;
  }
}
