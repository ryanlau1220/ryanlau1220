import { env } from "cloudflare:workers";
import { eq, sql } from "drizzle-orm";
import type { PublicationSettings } from "../lib/diary";
import { getDb } from "./db";
import { publications } from "./schema";

export function parsePublicationInput(input: unknown) {
  const data = input as
    | (Partial<PublicationSettings> & { id?: unknown; draftVersion?: unknown })
    | null;
  if (
    !data ||
    typeof data.id !== "string" ||
    typeof data.draftVersion !== "number" ||
    !Number.isSafeInteger(data.draftVersion) ||
    data.draftVersion < 1 ||
    typeof data.diary !== "boolean" ||
    typeof data.portfolio !== "boolean" ||
    typeof data.agent !== "boolean" ||
    !(data.diary || data.portfolio || data.agent)
  ) {
    throw new Error("Choose where to publish the saved draft.");
  }
  return {
    id: data.id,
    draftVersion: data.draftVersion,
    diary: data.diary,
    portfolio: data.portfolio,
    agent: data.agent,
  };
}

/** Capture the saved draft and its ordered media together, only if the reviewed version still exists. */
export async function approvePublication(input: ReturnType<typeof parsePublicationInput>) {
  const result = await env.DIARY_DB.prepare(`
    INSERT INTO publications (entry_id, revision, draft_version, diary_slug, portfolio, agent, snapshot, published_at)
    SELECT id, 1, draft_version, CASE WHEN ?1 THEN slug END, ?2, ?3,
      json_object(
        'id', id, 'slug', slug, 'title', title, 'eventName', event_name, 'entryDate', entry_date,
        'takeaways', json(takeaways), 'feeling', feeling, 'tags', json(tags), 'links', json(links),
        'photos', json(COALESCE((
          SELECT json_group_array(json_object(
            'id', id, 'url', '/photos/' || object_key, 'width', width, 'height', height, 'alt', alt
          ))
          FROM (SELECT * FROM photos WHERE entry_id = entries.id ORDER BY sort_order, created_at, id)
        ), '[]'))
      ), ?4
    FROM entries WHERE id = ?5 AND draft_version = ?6
    ON CONFLICT(entry_id) DO UPDATE SET
      revision = publications.revision + 1,
      draft_version = excluded.draft_version,
      diary_slug = excluded.diary_slug,
      portfolio = excluded.portfolio,
      agent = excluded.agent,
      snapshot = excluded.snapshot,
      published_at = excluded.published_at
    RETURNING revision
  `)
    .bind(+input.diary, +input.portfolio, +input.agent, Date.now(), input.id, input.draftVersion)
    .first<{ revision: number }>();
  if (!result)
    throw new Error("The draft changed. Reopen the editor and review the latest version.");
  return result;
}

export async function revokePublication(id: string) {
  await getDb()
    .update(publications)
    .set({
      revision: sql`${publications.revision} + 1`,
      diarySlug: null,
      portfolio: false,
      agent: false,
      snapshot: null,
      publishedAt: Date.now(),
    })
    .where(eq(publications.entryId, id))
    .run();
}

export async function isPublishedPhoto(key: string) {
  return Boolean(
    await env.DIARY_DB.prepare(`
      SELECT 1 FROM publications, json_each(publications.snapshot, '$.photos') AS media
      WHERE entry_id = ?1 AND diary_slug IS NOT NULL AND json_extract(media.value, '$.url') = ?2
    `)
      .bind(key.split("/")[1], `/photos/${key}`)
      .first(),
  );
}
