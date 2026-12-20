import { env, waitUntil } from "cloudflare:workers";

export async function cleanupPhotos(entryId?: string) {
  const db = env.DIARY_DB;
  const { results } = await db
    .prepare(`
    SELECT removed.object_key FROM photo_cleanup AS removed
    WHERE (?1 IS NULL OR removed.entry_id = ?1)
      AND NOT EXISTS (SELECT 1 FROM photos WHERE object_key = removed.object_key)
      AND NOT EXISTS (
        SELECT 1 FROM publications AS published, json_each(published.snapshot, '$.photos') AS media
        WHERE published.entry_id = removed.entry_id AND published.diary_slug IS NOT NULL
          AND json_extract(media.value, '$.url') = '/photos/' || removed.object_key
      )
    ORDER BY removed.object_key LIMIT 40
  `)
    .bind(entryId ?? null)
    .all<{ object_key: string }>();
  if (!results.length) return;
  const keys = results.map(({ object_key }) => object_key);
  // A removed photo has no draft row, so a later approval cannot reference its object.
  await env.PHOTOS.delete(keys);
  await db.batch(
    keys.map((key) => db.prepare("DELETE FROM photo_cleanup WHERE object_key = ?").bind(key)),
  );
}

export function schedulePhotoCleanup(entryId: string) {
  waitUntil(
    cleanupPhotos(entryId).catch(() => {
      console.error("Diary photo cleanup is pending retry.");
    }),
  );
}
