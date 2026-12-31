/// <reference types="vite/client" />

declare namespace Cloudflare {
  interface Env {
    DIARY_ALLOW_PROVIDER_CALLS?: string;
  }
}

// Local sessions and fixtures can omit inference bindings.
type OptionalDiaryBinding = "AI" | "DIARY_VECTOR" | "PHOTO_EXTRACTION_RATE_LIMIT";
type DiaryRuntimeEnv = Omit<Cloudflare.Env, OptionalDiaryBinding> &
  Partial<Pick<Cloudflare.Env, OptionalDiaryBinding>>;
