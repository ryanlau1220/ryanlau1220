import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./worker.ts";

test("serves only sanitized observations from the public benchmark prefix", async () => {
  const queries: string[] = [];
  const gets: string[] = [];
  const benchmark = "agent-keyword-retrieval";
  const publicKey = `public/${benchmark}/run.json`;
  const privateKey = `history/${benchmark}/run.json`;
  const published = {
    schemaVersion: 1,
    benchmark,
    status: "failed",
    run: {
      id: "42.1",
      timestamp: "2026-12-20T12:40:00.000Z",
      commit: "c".repeat(40),
      environment: "github-actions/Linux/v24.14.0",
    },
  };
  const env = {
    ASSETS: {
      async fetch() {
        return new Response("docs");
      },
    },
    BENCHMARKS: {
      async list({ prefix }: { prefix: string }) {
        queries.push(prefix);
        return {
          objects: [
            { key: publicKey, size: 500 },
            { key: privateKey, size: 50 },
          ],
        };
      },
      async get(key: string) {
        gets.push(key);
        return {
          async json() {
            return { ...published, privateText: "restricted" };
          },
        };
      },
    },
  };
  const origin = "https://docs.ryanlau1220.dev";
  const response = await worker.fetch(new Request(`${origin}/api/benchmarks/${benchmark}`), env);
  assert.equal(response.status, 200);
  assert.deepEqual(queries, [`public/${benchmark}/`]);
  assert.deepEqual(gets, [publicKey]);
  assert.deepEqual(await response.json(), [published]);
  assert.equal(
    (await worker.fetch(new Request(`${origin}/api/benchmarks/${privateKey}`), env)).status,
    404,
  );
  assert.equal(
    (
      await worker.fetch(
        new Request(`${origin}/api/benchmarks/${benchmark}`, { method: "POST" }),
        env,
      )
    ).status,
    405,
  );
});
