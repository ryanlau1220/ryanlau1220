import { env, waitUntil } from "cloudflare:workers";
import type { DiaryEntry } from "../lib/diary";
import { formatKnowledgeBody, serializeConcept } from "./okf";
import { runVectorJobs } from "./vector-sync";

interface PendingPublication {
  entry_id: string;
  revision: number;
  snapshot: string | null;
  published_at: number | null;
}

/** Apply one coalesced event. The write and acknowledgement both check the revision. */
export async function synchronizePublication(id: string) {
  const db = env.DIARY_DB;
  const pending = await db
    .prepare(`
    SELECT o.entry_id, o.revision, p.snapshot, p.published_at FROM publication_outbox AS o
    LEFT JOIN publications AS p ON p.entry_id = o.entry_id AND p.revision = o.revision
    WHERE o.entry_id = ?
  `)
    .bind(id)
    .first<PendingPublication>();
  if (!pending) return;

  const { entry_id, revision, snapshot, published_at } = pending;
  const currentJob = "SELECT 1 FROM publication_outbox WHERE entry_id = ?1 AND revision = ?2";
  const entry = snapshot ? (JSON.parse(snapshot) as DiaryEntry) : null;
  if (entry && published_at === null) throw new Error("Published entry is missing its timestamp");
  const apply = entry
    ? db
        .prepare(`
      INSERT INTO knowledge_documents (entry_id, revision, markdown, search_text, synchronized_at)
      SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (${currentJob})
      ON CONFLICT(entry_id) DO UPDATE SET revision = excluded.revision,
        markdown = excluded.markdown, search_text = excluded.search_text,
        synchronized_at = excluded.synchronized_at
    `)
        .bind(
          entry_id,
          revision,
          serializeConcept(entry, revision, published_at!),
          `${entry.title}\n${formatKnowledgeBody(entry)}`,
          Date.now(),
        )
    : db
        .prepare(`
      DELETE FROM knowledge_documents WHERE entry_id = ?1 AND EXISTS (${currentJob})
      AND NOT EXISTS (SELECT 1 FROM publications WHERE entry_id = ?1 AND snapshot IS NOT NULL)
    `)
        .bind(entry_id, revision);

  await db.batch([
    apply,
    db
      .prepare(`
      INSERT INTO knowledge_vectors (entry_id, revision)
      SELECT entry_id, revision FROM publications
      WHERE entry_id = ?1 AND revision = ?2 AND agent = 1 AND EXISTS (${currentJob})
      ON CONFLICT(entry_id, revision) DO NOTHING
    `)
      .bind(entry_id, revision),
    db
      .prepare("DELETE FROM publication_outbox WHERE entry_id = ? AND revision = ?")
      .bind(entry_id, revision),
  ]);
}

export function schedulePublicationSync(id: string) {
  waitUntil(
    synchronizePublication(id)
      .then(() => runVectorJobs(id))
      .catch(() => {
        console.error("Diary knowledge synchronization is pending retry.");
      }),
  );
}

/** Requeue missing and stale projections and give failed jobs another chance. */
export async function reconcileKnowledge() {
  const db = env.DIARY_DB;
  await db
    .prepare(`
    INSERT INTO publication_outbox (entry_id, revision, updated_at)
    SELECT p.entry_id, p.revision, CAST(unixepoch('subsec') * 1000 AS INTEGER)
    FROM publications AS p LEFT JOIN knowledge_documents AS d ON d.entry_id = p.entry_id
    WHERE (p.snapshot IS NOT NULL AND (d.revision IS NULL OR d.revision <> p.revision))
       OR (p.snapshot IS NULL AND d.entry_id IS NOT NULL)
    LIMIT 50
    ON CONFLICT(entry_id) DO UPDATE SET revision = excluded.revision,
      updated_at = excluded.updated_at WHERE publication_outbox.revision <> excluded.revision
  `)
    .run();
  const { results } = await db
    .prepare(`
    SELECT entry_id FROM publication_outbox ORDER BY updated_at, entry_id LIMIT 10
  `)
    .all<{ entry_id: string }>();
  for (const job of results) {
    try {
      await synchronizePublication(job.entry_id);
    } catch {
      await db
        .prepare("UPDATE publication_outbox SET updated_at = ? WHERE entry_id = ?")
        .bind(Date.now(), job.entry_id)
        .run();
      console.error("Diary knowledge synchronization requires retry.");
    }
  }
}
