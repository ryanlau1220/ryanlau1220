import { env } from "cloudflare:workers";

export interface SiteConfig {
  /** Public origin of this portfolio, without a trailing slash. */
  siteUrl: string;
  /** Public origin of the diary app, or null when it is not configured. */
  diaryUrl: string | null;
  agentUrl: string | null;
  docsUrl: string | null;
  /** Cloudflare Web Analytics token, or null to skip the beacon. */
  analyticsToken: string | null;
  contactSiteKey: string | null;
}

function origin(value: string | undefined) {
  const trimmed = value?.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Reads the deployment-specific URLs from Worker vars (cloudflare.config.ts, or .env locally). */
export function readSiteConfig(requestUrl?: string): SiteConfig {
  return {
    siteUrl: origin(env.SITE_URL) ?? (requestUrl ? new URL(requestUrl).origin : ""),
    diaryUrl: origin(env.DIARY_URL),
    agentUrl: origin(env.AGENT_URL),
    docsUrl: origin(env.DOCS_URL),
    contactSiteKey:
      env.CONTACT_EMAIL && env.CONTACT_FROM && env.CONTACT_TO && env.TURNSTILE_SECRET_KEY
        ? env.TURNSTILE_SITE_KEY?.trim() || null
        : null,
    analyticsToken: env.CF_ANALYTICS_TOKEN?.trim() || null,
  };
}
