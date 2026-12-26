import assert from "node:assert/strict";
import { test } from "node:test";
import { generateOpenApi } from "./openapi.mjs";

test("the generated reference covers the four apps and excludes owner operations", async () => {
  const spec = await generateOpenApi();
  assert.equal(
    spec.paths["/knowledge/{id}.md"].get.responses[200].content["text/markdown"].schema.type,
    "string",
  );
  assert.equal(
    spec.paths["/api/ag-ui"].post.responses[200].content["text/event-stream"].schema.type,
    "string",
  );
  assert.equal(spec.paths["/api/guestbook"].post.servers[0].url, "https://ryanlau1220.dev");
  assert.equal(spec.paths["/api/contact"].post.servers[0].url, "https://ryanlau1220.dev");
  assert.equal(
    spec.paths["/api/benchmarks/agent-keyword-retrieval"].get.servers[0].url,
    "https://docs.ryanlau1220.dev",
  );
  const operations = Object.values(spec.paths)
    .flatMap(Object.values)
    .map(({ operationId }) => operationId);
  assert.equal(new Set(operations).size, operations.length);
  for (const name of [
    "publishEntry",
    "createEntry",
    "uploadPhoto",
    "loadPhotoReview",
    "loadPortfolioKnowledge",
  ]) {
    assert.ok(!operations.includes(name), name);
  }
});
