import { env } from "cloudflare:workers";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type { PortfolioNote } from "@workspace/knowledge";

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
