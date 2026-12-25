import { env } from "cloudflare:workers";
import { implement } from "@orpc/server";
import { setResponseHeader } from "@tanstack/react-start/server";
import { portfolioAppContract } from "@workspace/api/portfolio";
import type { PortfolioNote } from "@workspace/knowledge";

export const list = implement(portfolioAppContract.loadPortfolioKnowledge).handler(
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
