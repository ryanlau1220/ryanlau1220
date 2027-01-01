import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createTestServer } from "@cloudflare/test-server";
import { bindings } from "cf/config";
import * as fc from "fast-check";
import { parseDocument } from "yaml";
import diaryConfig from "../cloudflare.config.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

async function migrate(db) {
  const directory = resolve(root, "diary/migrations");
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) {
    const sql = await readFile(resolve(directory, name), "utf8");
    await db.batch(sql.split("--> statement-breakpoint").map((part) => db.prepare(part.trim())));
  }
}

const diaryId = "11111111-1111-4111-8111-111111111111";
const agentId = "22222222-2222-4222-8222-222222222222";
const portfolioId = "33333333-3333-4333-8333-333333333333";
const draftId = "44444444-4444-4444-8444-444444444444";

async function addEntry(db, id, title, diary, portfolio, agent) {
  const slug = title.toLowerCase().replaceAll(" ", "-");
  const date = "2026-12-19";
  const snapshot = {
    id,
    slug,
    title,
    entryDate: date,
    eventName: null,
    feeling: "",
    takeaways: [`Summary for ${title}`],
    tags: [],
    links: [],
    photos: [],
  };
  await db
    .prepare("INSERT INTO entries (id, slug, title, entry_date) VALUES (?, ?, ?, ?)")
    .bind(id, slug, title, date)
    .run();
  if (diary || portfolio || agent) {
    await db
      .prepare(`
      INSERT INTO publications (entry_id, revision, draft_version, diary_slug, portfolio, agent, snapshot, published_at)
      VALUES (?, 1, 1, ?, ?, ?, ?, ?)
    `)
      .bind(
        id,
        diary ? slug : null,
        Number(portfolio),
        Number(agent),
        JSON.stringify(snapshot),
        Date.now(),
      )
      .run();
  }
}

async function verifyPublicationRetries(diary, db) {
  const id = "77777777-7777-4777-8777-777777777777";
  const sync = () => diary.scheduled({ cron: "*/5 * * * *" });
  const read = () => diary.fetch(`/knowledge/${id}.md`);
  const queued = () =>
    db
      .prepare("SELECT revision FROM publication_outbox WHERE entry_id = ?")
      .bind(id)
      .first("revision");
  const replay = (revision) =>
    db
      .prepare("INSERT OR REPLACE INTO publication_outbox VALUES (?, ?, 0)")
      .bind(id, revision)
      .run();
  const publish = (revision, snapshot, slug) =>
    db
      .prepare(
        "UPDATE publications SET revision = ?, snapshot = ?, diary_slug = ? WHERE entry_id = ?",
      )
      .bind(revision, snapshot, slug, id)
      .run();
  await addEntry(db, id, "Publication Retry Fixture", true, false, false);
  const original = JSON.parse(
    await db
      .prepare("SELECT snapshot FROM publications WHERE entry_id = ?")
      .bind(id)
      .first("snapshot"),
  );
  let revision = 2;
  await publish(revision, "{", original.slug);
  await sync();
  assert.equal(await queued(), revision, "a failed projection must stay queued");
  await publish(revision, JSON.stringify(original), original.slug);
  await sync();
  assert.equal((await read()).status, 200, "a repaired snapshot can be retried");
  assert.equal(await queued(), null);

  // A revoked publication can have a previous document or none, but no current document.
  for (const [published, projections] of [
    [true, ["missing", "previous", "current"]],
    [false, ["missing", "previous"]],
  ]) {
    for (const projection of projections) {
      for (const delivery of ["missing", "previous", "current"]) {
        const scenario = `${published ? "published" : "revoked"}, ${projection} projection, ${delivery} job`;
        const previous = ++revision;
        await publish(previous, JSON.stringify(original), original.slug);
        await sync();

        const latest = ++revision;
        const marker = `revision-fixture-${latest}-approved`;
        const snapshot = JSON.stringify({ ...original, takeaways: [marker] });
        await publish(latest, published ? snapshot : null, published ? original.slug : null);
        if (projection === "current") await sync();
        if (projection === "missing") {
          await db.prepare("DELETE FROM knowledge_documents WHERE entry_id = ?").bind(id).run();
        }
        if (delivery === "missing") {
          await db.prepare("DELETE FROM publication_outbox WHERE entry_id = ?").bind(id).run();
        } else {
          await replay(delivery === "previous" ? previous : latest);
        }

        assert.equal(
          (await read()).status,
          projection === "current" ? 200 : 404,
          `${scenario}: only the active projected revision is readable before reconciliation`,
        );
        for (const attempt of ["first reconciliation", "replayed job"]) {
          if (attempt === "replayed job") await replay(delivery === "previous" ? previous : latest);
          await sync();
          const response = await read();
          assert.equal(response.status, published ? 200 : 404, `${scenario}: ${attempt}`);
          if (published) assert.ok((await response.text()).includes(marker), scenario);
          assert.equal(
            await db
              .prepare("SELECT revision FROM knowledge_documents WHERE entry_id = ?")
              .bind(id)
              .first("revision"),
            published ? latest : null,
            `${scenario}: derived document matches the active publication after ${attempt}`,
          );
          assert.equal(await queued(), null, `${scenario}: ${attempt} is acknowledged`);
        }
      }
    }
  }
}

// Replay a failure with FC_SEED and FC_PATH from the fast-check report. FC_RUNS overrides the run count.
async function verifyPublicationProperty(diary, db) {
  const id = "88888888-8888-4888-8888-888888888888";
  const sync = () => diary.scheduled({ cron: "*/5 * * * *" });
  const read = () => diary.fetch(`/knowledge/${id}.md`);
  await addEntry(db, id, "Publication Property Fixture", true, false, false);
  const original = JSON.parse(
    await db
      .prepare("SELECT snapshot FROM publications WHERE entry_id = ?")
      .bind(id)
      .first("snapshot"),
  );
  let revision = 1;
  let marker = "";
  const set = (snapshot, slug) =>
    db
      .prepare(
        "UPDATE publications SET revision = ?, snapshot = ?, diary_slug = ? WHERE entry_id = ?",
      )
      .bind(++revision, snapshot, slug, id)
      .run();
  const operations = fc.array(fc.constantFrom("publish", "revoke", "sync", "stale-job"), {
    minLength: 1,
    maxLength: 8,
  });
  const runs = Number(process.env.FC_RUNS) || 40;
  await fc.assert(
    fc.asyncProperty(operations, async (steps) => {
      await set(null, null);
      await db.prepare("DELETE FROM knowledge_documents WHERE entry_id = ?").bind(id).run();
      await db.prepare("DELETE FROM publication_outbox WHERE entry_id = ?").bind(id).run();
      let active = false;
      for (const step of steps) {
        if (step === "publish") {
          marker = `property-${revision + 1}-approved`;
          await set(JSON.stringify({ ...original, takeaways: [marker] }), original.slug);
          active = true;
        } else if (step === "revoke") {
          await set(null, null);
          active = false;
        } else if (step === "sync") {
          await sync();
        } else {
          await db
            .prepare("INSERT OR REPLACE INTO publication_outbox VALUES (?, ?, 0)")
            .bind(id, revision - 1)
            .run();
        }
        // Revocation is immediate: a revoked note is never readable, even before reconciliation.
        if (!active) assert.equal((await read()).status, 404, `${steps}: revoked note readable`);
      }
      for (const attempt of [1, 2]) {
        await sync();
        const response = await read();
        assert.equal(response.status, active ? 200 : 404, `${steps}: final state, pass ${attempt}`);
        if (active) assert.ok((await response.text()).includes(marker), `${steps}: stale content`);
        assert.equal(
          await db
            .prepare("SELECT revision FROM knowledge_documents WHERE entry_id = ?")
            .bind(id)
            .first("revision"),
          active ? revision : null,
          `${steps}: derived document must match the active publication, pass ${attempt}`,
        );
        assert.equal(
          await db
            .prepare("SELECT count(*) AS total FROM publication_outbox WHERE entry_id = ?")
            .bind(id)
            .first("total"),
          0,
          `${steps}: queue drains, pass ${attempt}`,
        );
      }
    }),
    {
      numRuns: runs,
      seed: process.env.FC_SEED ? Number(process.env.FC_SEED) : undefined,
      path: process.env.FC_PATH,
    },
  );
  console.log(`publication property held under ${runs} runs`);
}
async function verifyRevisionChangesDuringEmbedding(diary, agent, db, semanticMatches) {
  const id = "99999999-9999-4999-8999-999999999999";
  const title = "Concurrent Indexing Fixture";
  const sync = () => diary.scheduled({ cron: "*/5 * * * *" });
  const cite = (revision) => agent.fetch(`/api/sources/diary/${id}/${revision}`);
  const vectors = async () =>
    (await db.prepare("SELECT id FROM fixture_vectors ORDER BY id").all()).results.map(
      ({ id }) => id,
    );
  await addEntry(db, id, title, true, false, true);

  for (const revision of [1, 2]) {
    await db
      .prepare("INSERT OR REPLACE INTO fixture_embedding_gates VALUES (?, 0, 0)")
      .bind(title)
      .run();
    const indexing = sync();
    try {
      const deadline = Date.now() + 5_000;
      while (
        !(await db
          .prepare("SELECT entered FROM fixture_embedding_gates WHERE title = ?")
          .bind(title)
          .first("entered"))
      ) {
        assert.ok(Date.now() < deadline, `revision ${revision} entered embedding`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      const before = await cite(revision);
      assert.equal(
        before.status,
        200,
        "an approved revision is readable before indexing completes",
      );
      if (revision === 2) assert.match(await before.text(), /Replacement/);
      else await before.body.cancel();

      const replacement = revision === 1;
      await db
        .prepare(`UPDATE publications SET revision = revision + 1, agent = ?,
          diary_slug = CASE WHEN ? THEN diary_slug END,
          snapshot = CASE WHEN ? THEN json_set(snapshot, '$.body', 'Replacement') END
          WHERE entry_id = ?`)
        .bind(+replacement, +replacement, +replacement, id)
        .run();
      assert.equal((await cite(revision)).status, 404);
      assert.deepEqual(await semanticMatches(), []);
    } finally {
      await db
        .prepare("UPDATE fixture_embedding_gates SET released = 1 WHERE title = ?")
        .bind(title)
        .run();
      await indexing;
    }
    assert.deepEqual(await vectors(), [], `revision ${revision} must never reach the index`);
  }

  await sync();
  assert.deepEqual(await vectors(), []);
  assert.equal((await cite(2)).status, 404);
  assert.equal((await diary.fetch(`/knowledge/${id}.md`)).status, 404);
}

async function measurePublication({ diary, portfolio, agent, db }) {
  const samples = 20;
  const id = "66666666-6666-4666-8666-666666666666";
  const durations = { diary: [], portfolio: [], agent: [] };
  await addEntry(db, id, "Synthetic Publication Timing", true, true, true);
  const project = () => diary.scheduled({ cron: "*/5 * * * *" });
  await project();
  for (let revision = 2; revision <= samples + 1; revision++) {
    const token = `synthetic-timing-${revision}-done`;
    const started = performance.now();
    await db
      .prepare(`
        UPDATE publications SET revision = ?, snapshot = json_set(snapshot, '$.takeaways[0]', ?)
        WHERE entry_id = ?
      `)
      .bind(revision, token, id)
      .run();
    await project();
    const reads = {
      diary: diary.fetch(`/knowledge/${id}.md`),
      portfolio: portfolio.fetch("/"),
      agent: agent.fetch(`/api/sources/diary/${id}/${revision}`),
    };
    await Promise.all(
      Object.entries(reads).map(async ([consumer, request]) => {
        const response = await request;
        assert.equal(response.status, 200);
        assert.ok(
          (await response.text()).includes(token),
          `${consumer} must serve the new revision`,
        );
        durations[consumer].push(performance.now() - started);
      }),
    );
  }
  const endpoints = Object.fromEntries(
    Object.entries(durations).map(([name, values]) => {
      const sorted = values.sort((left, right) => left - right);
      const nearestRank = (p) => Math.round(sorted[Math.ceil(p * sorted.length) - 1]);
      return [name, { p50Ms: nearestRank(0.5), p95Ms: nearestRank(0.95) }];
    }),
  );
  console.log(
    JSON.stringify({
      schemaVersion: 1,
      workload: "local synthetic revision write, immediate reconciliation, consumer HTTP read",
      samples,
      endpoints,
    }),
  );
}

test("the built Workers enforce independent publication flags and immediate revocation", async () => {
  const fixtureCode = await readFile(
    resolve(root, "diary/tests/knowledge-provider.fixture.mjs"),
    "utf8",
  );
  const server = createTestServer({
    remoteBindings: false,
    workers: [
      {
        projectDir: resolve(root, "diary"),
        envOverrides: {
          BETTER_AUTH_SECRET: bindings.text("fixture-secret-at-least-32-characters"),
          GITHUB_CLIENT_ID: bindings.text("fixture"),
          GITHUB_CLIENT_SECRET: bindings.text("fixture"),
          OWNER_GITHUB_ID: bindings.text("fixture"),
          AI: bindings.worker({ worker: "knowledge-fixture", exportName: "EmbeddingFixture" }),
          DIARY_VECTOR: bindings.worker({
            worker: "knowledge-fixture",
            exportName: "VectorFixture",
          }),
        },
      },
      {
        projectDir: resolve(root, "portfolio"),
        envOverrides: {
          DIARY_URL: bindings.text("https://diary-preview.example"),
          TURNSTILE_SECRET_KEY: bindings.text(""),
          VISITOR_LOG_RATE_LIMIT_SALT: bindings.text(""),
        },
      },
      {
        projectDir: resolve(root, "agent"),
        envOverrides: {
          TURNSTILE_SECRET_KEY: bindings.text("fixture"),
          AI: bindings.worker({ worker: "knowledge-fixture", exportName: "EmbeddingFixture" }),
          VECTOR_INDEX: bindings.worker({
            worker: "knowledge-fixture",
            exportName: "VectorFixture",
          }),
        },
      },
      { projectDir: resolve(root, "mcp") },
      {
        miniflareConfig: {
          name: "knowledge-fixture",
          compatibilityDate: "2025-09-02",
          env: {
            DB: { type: "d1", id: diaryConfig.worker.env.DIARY_DB.id },
            SEARCH: { type: "worker", worker: "diary", exportName: "AgentKnowledge" },
          },
          manifest: {
            mainModule: "index.js",
            modules: {
              "index.js": { type: "esm", contents: fixtureCode },
            },
          },
        },
      },
    ],
  });

  try {
    await server.listen();
    const diary = server.getWorker("diary");
    const portfolio = server.getWorker("portfolio");
    const agent = server.getWorker("agent");
    const knowledgeMcp = server.getWorker("mcp");
    const mcpRequest = (method, params, headers = {}) =>
      knowledgeMcp.fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-11-25",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
    const mcpResult = async (method, params) => {
      const response = await mcpRequest(method, params);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      if (response.headers.get("content-type").includes("text/event-stream")) {
        const payload = (await response.text())
          .split("\n")
          .find((line) => line.startsWith("data:"));
        assert.ok(payload);
        return JSON.parse(payload.slice(5)).result;
      }
      return (await response.json()).result;
    };
    const mcpTool = (name, args) => mcpResult("tools/call", { name, arguments: args });
    const { DIARY_DB: db, PHOTOS: bucket } = await diary.getEnv();
    await migrate(db);
    const guestbook = await portfolio.fetch("/api/guestbook");
    assert.equal(guestbook.status, 200);
    assert.equal(guestbook.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await guestbook.json(), {
      enabled: false,
      turnstileSiteKey: null,
      realtime: null,
      entries: [],
    });
    const rejectedComment = await portfolio.fetch("/api/guestbook", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://outside.example" },
      body: JSON.stringify({ message: "Fixture comment", turnstileToken: "fixture" }),
    });
    assert.equal(rejectedComment.status, 403);
    const vectorApi = server.getWorker("knowledge-fixture");
    await db.batch([
      db.prepare("CREATE TABLE fixture_vectors (id text PRIMARY KEY)"),
      db.prepare("CREATE TABLE fixture_embedding_calls (id integer PRIMARY KEY)"),
      db.prepare(
        "CREATE TABLE fixture_embedding_gates (title text PRIMARY KEY, entered int, released int)",
      ),
    ]);
    const embeddingCalls = () =>
      db.prepare("SELECT count(*) AS total FROM fixture_embedding_calls").first("total");
    const semanticMatches = async () => (await vectorApi.fetch("/search")).json();
    const keywordMatches = async () =>
      (await vectorApi.fetch("/search?term=Approved&keyword")).json();
    await addEntry(db, diaryId, "Diary Public Only", true, false, false);
    await addEntry(db, agentId, "Agent Approved Only", false, false, true);
    await addEntry(db, portfolioId, "Portfolio Approved Only", false, true, false);
    await addEntry(db, draftId, "Private Draft Only", false, false, false);
    const photoId = "55555555-5555-4555-8555-555555555555";
    const objectKey = `entries/${diaryId}/${photoId}.jpg`;
    await bucket.put(objectKey, "test image");
    await db
      .prepare(
        "INSERT INTO photos (id, entry_id, object_key, width, height) VALUES (?, ?, ?, 1, 1)",
      )
      .bind(photoId, diaryId, objectKey)
      .run();
    await db
      .prepare(`
      UPDATE publications SET snapshot = json_insert(snapshot, '$.photos[0]',
        json_object('url', '/photos/' || ?1)) WHERE entry_id = ?2
    `)
      .bind(objectKey, diaryId)
      .run();
    await db.prepare("DELETE FROM photos WHERE id = ?").bind(photoId).run();
    await diary.scheduled({ cron: "*/5 * * * *" });

    const tools = await mcpResult("tools/list", {});
    assert.deepEqual(tools.tools.map(({ name }) => name).sort(), [
      "read_approved_diary",
      "search_approved_diary",
    ]);
    assert.ok(tools.tools.every(({ annotations }) => annotations.readOnlyHint));
    assert.equal(
      (await mcpRequest("tools/list", {}, { Origin: "https://cross-site.example" })).status,
      403,
    );
    const searchTool = (query) => mcpTool("search_approved_diary", { query });
    const readTool = (id, revision = 1) => mcpTool("read_approved_diary", { id, revision });
    assert.deepEqual(
      (await searchTool("Approved")).structuredContent.sources.map(({ id }) => id),
      [agentId],
    );
    assert.match((await readTool(agentId)).structuredContent.source.body, /Agent Approved Only/);
    for (const id of [diaryId, portfolioId, draftId]) {
      assert.equal((await readTool(id)).structuredContent.source, null);
    }

    assert.equal((await diary.fetch(`/photos/${objectKey}`)).status, 200);
    assert.ok(await bucket.head(objectKey));
    const okf = await (await diary.fetch("/knowledge/index.md")).text();
    const indexMetadata = parseDocument(okf.split("\n---\n", 2)[0].slice(4), {
      uniqueKeys: true,
      version: "1.2",
    });
    assert.deepEqual(indexMetadata.errors, []);
    assert.deepEqual(indexMetadata.toJS(), {
      okf_version: "0.3",
      title: "Diary knowledge",
      description: "Publicly approved Diary entries.",
    });
    assert.match(okf, new RegExp(diaryId));
    const concept = await (await diary.fetch(`/knowledge/${diaryId}.md`)).text();
    const conceptMetadata = parseDocument(concept.split("\n---\n", 2)[0].slice(4), {
      uniqueKeys: true,
      version: "1.2",
    });
    assert.deepEqual(conceptMetadata.errors, []);
    assert.equal(conceptMetadata.toJS().type, "DiaryEntry");
    assert.equal(conceptMetadata.toJS().generated.by, "process:diary-publication");
    assert.deepEqual(conceptMetadata.toJS().tags, []);
    for (const id of [agentId, portfolioId, draftId]) {
      assert.doesNotMatch(okf, new RegExp(id));
      assert.equal((await diary.fetch(`/knowledge/${id}.md`)).status, 404);
    }
    const home = await portfolio.fetch("/");
    assert.equal(home.status, 200);
    assert.match(home.headers.get("Cache-Control"), /no-store/);
    const body = await home.text();
    assert.match(body, /Summary for Portfolio Approved Only/);
    assert.doesNotMatch(body, /diary-preview\.example\/portfolio-approved-only/);
    assert.doesNotMatch(
      body,
      /Summary for (Agent Approved Only|Diary Public Only|Private Draft Only)/,
    );

    const citationPath = (id) => `/api/sources/diary/${id}/1`;
    const citation = await agent.fetch(citationPath(agentId));
    assert.equal(citation.status, 200);
    assert.match(citation.headers.get("Cache-Control"), /no-store/);
    assert.match(await citation.text(), /Summary for Agent Approved Only/);
    for (const id of [diaryId, portfolioId, draftId]) {
      assert.equal((await agent.fetch(citationPath(id))).status, 404);
    }

    assert.deepEqual(
      (await keywordMatches()).map(({ id }) => id),
      [agentId],
    );
    assert.equal(await embeddingCalls(), 1);
    assert.deepEqual(
      (await semanticMatches()).map(({ id, revision }) => ({ id, revision })),
      [{ id: agentId, revision: 1 }],
    );
    await diary.scheduled({ cron: "*/5 * * * *" });
    assert.equal(await embeddingCalls(), 1);

    // A distribution-only change creates a new publication but can reuse the same embedding.
    await db
      .prepare("UPDATE publications SET revision = 2, portfolio = 1 WHERE entry_id = ?")
      .bind(agentId)
      .run();
    await db
      .prepare("UPDATE publications SET portfolio = 1, revision = 2 WHERE entry_id = ?")
      .bind(diaryId)
      .run();
    assert.deepEqual(await semanticMatches(), []);
    await diary.scheduled({ cron: "*/5 * * * *" });
    const homeWithBothDestinations = await (await portfolio.fetch("/")).text();
    assert.match(
      homeWithBothDestinations,
      /href="https:\/\/diary-preview\.example\/diary-public-only"/,
    );
    assert.equal(await embeddingCalls(), 1);
    assert.deepEqual(
      (await semanticMatches()).map(({ revision }) => revision),
      [2],
    );

    await db
      .prepare(`
      UPDATE publications SET revision = 3, snapshot = json_set(snapshot, '$.body', 'Newly approved note')
      WHERE entry_id = ?
    `)
      .bind(agentId)
      .run();
    await diary.scheduled({ cron: "*/5 * * * *" });
    assert.equal(await embeddingCalls(), 2);
    assert.deepEqual(
      (await semanticMatches()).map(({ revision }) => revision),
      [3],
    );

    // Keep the derived documents stale and prove the serving paths still honor D1 policy.
    await db
      .prepare(`
      UPDATE publications SET revision = revision + 1, agent = 0, portfolio = 0, diary_slug = NULL, snapshot = NULL
    `)
      .run();
    assert.equal(
      (await db.prepare("SELECT count(*) AS total FROM knowledge_documents").first()).total,
      3,
    );
    assert.equal((await diary.fetch(`/knowledge/${diaryId}.md`)).status, 404);
    assert.equal((await agent.fetch(citationPath(agentId))).status, 404);
    assert.equal((await diary.fetch(`/photos/${objectKey}`)).status, 404);
    assert.doesNotMatch(await (await portfolio.fetch("/")).text(), /Portfolio Approved Only/);
    assert.deepEqual(await semanticMatches(), []);
    assert.deepEqual(await keywordMatches(), []);
    assert.equal((await readTool(agentId, 3)).structuredContent.source, null);
    assert.deepEqual((await searchTool("Approved")).structuredContent.sources, []);
    await db.prepare("UPDATE knowledge_vectors SET next_attempt_at = 0").run();
    await diary.scheduled({ cron: "*/5 * * * *" });
    assert.equal(
      (await db.prepare("SELECT count(*) AS total FROM knowledge_documents").first()).total,
      0,
    );
    assert.equal(await bucket.head(objectKey), null);
    assert.equal(
      await db.prepare("SELECT count(*) AS total FROM fixture_vectors").first("total"),
      0,
    );
    await verifyPublicationRetries(diary, db);
    await verifyPublicationProperty(diary, db);
    await verifyRevisionChangesDuringEmbedding(diary, agent, db, semanticMatches);
    if (process.env.DIARY_MEASURE_PUBLICATION === "1")
      await measurePublication({ diary, portfolio, agent, db });
  } catch (error) {
    server.debug();
    throw error;
  } finally {
    await server.close();
  }
});
