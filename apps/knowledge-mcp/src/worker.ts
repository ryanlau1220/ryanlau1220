import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { type AgentKnowledgeService, isPublicationId } from "@ryanlau/knowledge";
import {
  knowledgeSearchTerms,
  readApprovedKnowledge,
  searchApprovedKnowledge,
} from "@ryanlau/knowledge/tools";
import { z } from "zod";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

type Env = { DIARY_KNOWLEDGE: AgentKnowledgeService };

const source = z.object({
  id: z.string().refine(isPublicationId),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  title: z.string(),
  date: z.string(),
  body: z.string(),
});

function result<T extends Record<string, unknown>>(data: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

const unavailable = {
  isError: true,
  content: [
    { type: "text" as const, text: "Approved Diary knowledge is temporarily unavailable." },
  ],
};

function createServer(service: AgentKnowledgeService) {
  const server = new McpServer({ name: "ryanlau-knowledge", version: "1.0.0" });
  server.registerTool(
    "search_approved_diary",
    {
      description: "Search Diary entries currently approved for Agent access. Returns excerpts.",
      inputSchema: z.object({ query: z.string().trim().min(2).max(240) }).strict(),
      outputSchema: z.object({ sources: z.array(source).max(3) }),
      annotations,
    },
    async ({ query }) => {
      try {
        const sources = await searchApprovedKnowledge(service, knowledgeSearchTerms(query));
        return result({ sources });
      } catch {
        return unavailable;
      }
    },
  );
  server.registerTool(
    "read_approved_diary",
    {
      description:
        "Read the exact approved revision returned by search. A revoked revision is unavailable.",
      inputSchema: source.pick({ id: true, revision: true }).strict(),
      outputSchema: z.object({ source: source.nullable() }),
      annotations,
    },
    async (ref) => {
      try {
        return result({ source: await readApprovedKnowledge(service, ref) });
      } catch {
        return unavailable;
      }
    },
  );
  return server;
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (url.pathname !== "/mcp" || !loopback.has(url.hostname))
      return new Response(null, { status: 404, headers });
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== url.origin)
      return new Response(null, { status: 403, headers });
    if (request.method !== "POST")
      return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } });

    // A fresh server per request avoids sharing transport or tool state between clients.
    const handler = createMcpHandler(() => createServer(env.DIARY_KNOWLEDGE), {
      responseMode: "json",
      maxRequestBodySize: 8192,
    });
    const response = await handler.fetch(request);
    const result = new Response(response.body, response);
    for (const [name, value] of Object.entries(headers)) result.headers.set(name, value);
    return result;
  },
};
