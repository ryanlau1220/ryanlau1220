import { call, implement } from "@orpc/server";
import { benchmarkPath, docsPublicContract } from "@workspace/api/docs";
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

const listRuns = implement(docsPublicContract.listAgentKeywordRetrievalRuns)
  .$context<{ bucket: BenchmarksBucket }>()
  .handler(async ({ context: { bucket } }) => {
    const prefix = `public/${RETRIEVAL_BENCHMARK}/`;
    const { objects } = await bucket.list({ prefix, limit: 30 });
    const records = await Promise.all(
      objects.map(async ({ key, size }) => {
        if (!key.startsWith(prefix) || size > 8192) return null;
        try {
          const object = await bucket.get(key);
          return object ? sanitizeRetrievalRun(await object.json()) : null;
        } catch {
          return null;
        }
      }),
    );
    return records.filter((record) => record !== null);
  });

export default {
  async fetch(request: Request, env: Env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/api/benchmarks/")) return env.ASSETS.fetch(request);
    const headers = { "X-Content-Type-Options": "nosniff" };
    if (path !== benchmarkPath)
      return Response.json({ error: "Unknown benchmark." }, { status: 404, headers });
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
    }

    try {
      const records = await call(listRuns, undefined, { context: { bucket: env.BENCHMARKS } });
      return Response.json(records, {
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
