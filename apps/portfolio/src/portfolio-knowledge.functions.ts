import { env } from "cloudflare:workers";
import type { PortfolioNote } from "@ryanlau/knowledge";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

export const loadPortfolioKnowledge = createServerFn({ method: "GET" }).handler(
  async (): Promise<PortfolioNote[]> => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      return (await env.DIARY_KNOWLEDGE?.listPortfolioKnowledge()) ?? [];
    } catch {
      // Keep the curated work and timeline available during a Diary outage.
      return [];
    }
  },
);
