import { env } from "cloudflare:workers";
import { createHash } from "node:crypto";
import { isPublicationRef } from "@workspace/knowledge";
import {
  DIARY_PASSAGE_LENGTH,
  EMBEDDING_MODEL,
  isEmbedding,
} from "@workspace/knowledge/embeddings";
import type { DiaryEntry } from "../lib/diary";
import { formatKnowledgeBody } from "./okf";

const JOB_LEASE_MS = 5 * 60 * 1000;
const MUTATION_GRACE_MS = 60 * 1000;

type VectorJob = { entry_id: string; revision: number };

export function vectorPublicationRef(id: string) {
  const [entryId, version, ...extra] = id.split(":");
  const ref = { id: entryId, revision: Number(version) };
  return !extra.length && version === String(ref.revision) && isPublicationRef(ref) ? ref : null;
}

async function currentSource(db: D1Database, { entry_id, revision }: VectorJob) {
  return db
    .prepare(`
    SELECT snapshot FROM publications WHERE entry_id = ? AND revision = ? AND agent = 1
  `)
    .bind(entry_id, revision)
    .first<string>("snapshot");
}

export async function runVectorJobs(entryId?: string) {
  const { DIARY_DB: db, DIARY_VECTOR: index, AI }: DiaryRuntimeEnv = env;
  if (!index || !AI || env.DIARY_ALLOW_PROVIDER_CALLS === "false") return;
  const { results: jobs } = await db
    .prepare(`
    SELECT v.entry_id, v.revision FROM knowledge_vectors AS v
    LEFT JOIN publications AS p ON p.entry_id = v.entry_id AND p.revision = v.revision AND p.agent = 1
    WHERE v.next_attempt_at <= ?1 AND (?2 IS NULL OR v.entry_id = ?2)
      AND (v.indexed_at IS NULL OR p.entry_id IS NULL)
    ORDER BY p.entry_id IS NULL, v.next_attempt_at, v.entry_id, v.revision LIMIT 4
  `)
    .bind(Date.now(), entryId ?? null)
    .all<VectorJob>();

  for (const job of jobs) {
    try {
      await runJob(job, AI, index, db);
    } catch {
      console.error("Diary semantic indexing is pending retry.");
    }
  }
}

async function runJob(job: VectorJob, ai: Ai, index: VectorizeIndex, db: D1Database) {
  const { entry_id, revision } = job;
  const now = Date.now();
  const lease = now + JOB_LEASE_MS;
  const claimed = await db
    .prepare(`
    UPDATE knowledge_vectors SET next_attempt_at = ?1
    WHERE entry_id = ?2 AND revision = ?3 AND next_attempt_at <= ?4
    RETURNING revision
  `)
    .bind(lease, entry_id, revision, now)
    .first<number>("revision");
  if (claimed === null) return;

  const id = `${entry_id}:${revision}`;
  const snapshot = await currentSource(db, job);
  if (!snapshot) {
    await removeVector(job, id, lease, index, db);
    return;
  }

  const entry = JSON.parse(snapshot) as DiaryEntry;
  const text = `${entry.title}\n${formatKnowledgeBody(entry).slice(0, DIARY_PASSAGE_LENGTH)}`;
  const hash = createHash("sha256").update(EMBEDDING_MODEL).update("\0").update(text).digest("hex");
  const values = await resolveEmbedding(job, text, hash, ai, index, db);
  // A superseded job can always delete its own vector without touching the current revision.
  if (!(await currentSource(db, job))) {
    await removeVector(job, id, lease, index, db);
    return;
  }
  await index.upsert([{ id, values }]);
  const nowIndexed = Date.now();
  await db
    .prepare(`
    UPDATE knowledge_vectors SET indexed_at = ?1, next_attempt_at = ?2, embedding_hash = ?3
    WHERE entry_id = ?4 AND revision = ?5 AND next_attempt_at = ?6
  `)
    .bind(nowIndexed, nowIndexed + MUTATION_GRACE_MS, hash, entry_id, revision, lease)
    .run();
}

async function resolveEmbedding(
  job: VectorJob,
  text: string,
  hash: string,
  ai: Ai,
  index: VectorizeIndex,
  db: D1Database,
) {
  const previous = await db
    .prepare(`
    SELECT revision FROM knowledge_vectors
    WHERE entry_id = ? AND embedding_hash = ? AND indexed_at IS NOT NULL
    ORDER BY revision DESC LIMIT 1
  `)
    .bind(job.entry_id, hash)
    .first<number>("revision");
  if (previous !== null) {
    const [stored] = await index.getByIds([`${job.entry_id}:${previous}`]);
    const values = stored && Array.from(stored.values);
    if (isEmbedding(values)) return values;
  }
  const signal = AbortSignal.timeout(20_000);
  const result = await ai.run(EMBEDDING_MODEL, { text: [text] }, { signal });
  signal.throwIfAborted();
  const values = "data" in result ? result.data?.[0] : undefined;
  if (!isEmbedding(values)) throw new Error("Invalid Diary embedding");
  return values;
}

async function removeVector(
  job: VectorJob,
  id: string,
  lease: number,
  index: VectorizeIndex,
  db: D1Database,
) {
  await index.deleteByIds([id]);
  await db
    .prepare(`
    DELETE FROM knowledge_vectors WHERE entry_id = ? AND revision = ? AND next_attempt_at = ?
  `)
    .bind(job.entry_id, job.revision, lease)
    .run();
}

export async function reconcileVectors() {
  const { DIARY_DB: db, DIARY_VECTOR, AI }: DiaryRuntimeEnv = env;
  if (!DIARY_VECTOR || !AI || env.DIARY_ALLOW_PROVIDER_CALLS === "false") return;
  await db
    .prepare(`
    INSERT INTO knowledge_vectors (entry_id, revision)
    SELECT p.entry_id, p.revision FROM publications AS p
    JOIN knowledge_documents AS d ON d.entry_id = p.entry_id AND d.revision = p.revision
    LEFT JOIN knowledge_vectors AS v ON v.entry_id = p.entry_id AND v.revision = p.revision
    WHERE p.agent = 1 AND v.entry_id IS NULL
    ORDER BY p.published_at, p.entry_id LIMIT 50
    ON CONFLICT(entry_id, revision) DO NOTHING
  `)
    .run();
  await runVectorJobs();
}
