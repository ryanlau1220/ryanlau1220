import { RETRIEVAL_BENCHMARK, sanitizeRetrievalRun } from "@workspace/benchmarks";

interface BenchmarksBucket {
  list(options: {
    prefix: string;
    limit: number;
  }): Promise<{ objects: { key: string; size: number }[] }>;
  get(key: string): Promise<{ json(): Promise<unknown> } | null>;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  BENCHMARKS: BenchmarksBucket;
}

const endpoint = `/api/benchmarks/${RETRIEVAL_BENCHMARK}`;

export default {
  async fetch(request: Request, env: Env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/api/benchmarks/")) return env.ASSETS.fetch(request);
    const headers = { "X-Content-Type-Options": "nosniff" };
    if (path !== endpoint)
      return Response.json({ error: "Unknown benchmark." }, { status: 404, headers });
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
    }

    try {
      const prefix = `public/${RETRIEVAL_BENCHMARK}/`;
      const { objects } = await env.BENCHMARKS.list({ prefix, limit: 30 });
      const records = await Promise.all(
        objects.map(async ({ key, size }) => {
          if (!key.startsWith(prefix) || size > 8192) return null;
          try {
            const object = await env.BENCHMARKS.get(key);
            return object ? sanitizeRetrievalRun(await object.json()) : null;
          } catch {
            return null;
          }
        }),
      );
      return Response.json(records.filter(Boolean), {
        headers: { ...headers, "Cache-Control": "public, max-age=300" },
      });
    } catch {
      return Response.json(
        { error: "Benchmark history is temporarily unavailable." },
        {
          status: 503,
          headers: { ...headers, "Cache-Control": "no-store" },
        },
      );
    }
  },
};
