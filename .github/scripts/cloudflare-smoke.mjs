import assert from "node:assert/strict";

const diary = "https://diary.ryanlau1220.dev";
const portfolio = "https://ryanlau1220.dev";
const agent = "https://agent.ryanlau1220.dev";
const docs = "https://docs.ryanlau1220.dev";

async function read(url, expected = 200) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, expected, url);
  return response;
}

await Promise.all([
  read(`${diary}/knowledge/index.md`).then((response) => {
    assert.match(response.headers.get("content-type"), /^text\/markdown/);
    return response.text();
  }),
  read(`${portfolio}/api/guestbook`).then(async (response) => {
    assert.ok(Array.isArray((await response.json()).entries));
  }),
  read(`${agent}/api/config`).then(async (response) => {
    assert.ok((await response.json()).turnstileSiteKey);
  }),
  read(`${docs}/openapi.json`).then(async (response) => {
    assert.ok((await response.json()).paths["/api/ag-ui"].post);
  }),
  read(`${docs}/api/benchmarks/agent-keyword-retrieval`).then(async (response) => {
    assert.ok(Array.isArray(await response.json()));
  }),
]);

const {
  DIARY_NOTE_ID: id,
  DIARY_NOTE_SLUG: slug,
  DIARY_REVISION: revision,
  DIARY_PREVIOUS_REVISION: previousRevision,
  DIARY_EXPECTED: expected,
} = process.env;
if (id || slug || revision || previousRevision) {
  assert.match(id ?? "", /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert.match(slug ?? "", /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.match(revision ?? "", /^[1-9][0-9]*$/);
  if (previousRevision) {
    assert.match(previousRevision, /^[1-9][0-9]*$/);
    assert.ok(BigInt(previousRevision) < BigInt(revision), "previous revision must be older");
  }
  assert.ok(expected === "published" || expected === "revoked");
  const status = expected === "published" ? 200 : 404;
  const [diaryNote, agentCitation, portfolioPage, diaryPage, oldCitation] = await Promise.all([
    read(`${diary}/knowledge/${id}.md`, status),
    read(`${agent}/api/sources/diary/${id}/${revision}`, status),
    read(`${portfolio}/`),
    read(`${diary}/${slug}`, status),
    previousRevision ? read(`${agent}/api/sources/diary/${id}/${previousRevision}`, 404) : undefined,
  ]);
  for (const response of [diaryNote, agentCitation, diaryPage, oldCitation]) {
    if (!response) continue;
    assert.match(response.headers.get("cache-control"), /\bno-store\b/);
    await response.body?.cancel();
  }
  const html = await portfolioPage.text();
  assert.equal(html.includes(`href="${diary}/${slug}"`), expected === "published", "Portfolio note link");
}
console.log("Cloudflare production smoke checks passed.");
