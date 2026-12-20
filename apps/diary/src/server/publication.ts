import { env } from "cloudflare:workers";
import type { PublicationDestination, PublicationSettings } from "../lib/diary";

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
        'id', id, 'slug', slug, 'title', title, 'kind', kind, 'body', body,
        'eventName', event_name, 'entryDate', entry_date,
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
    WHERE publications.snapshot IS NULL
      OR publications.draft_version <> excluded.draft_version
      OR publications.diary_slug IS NOT excluded.diary_slug
      OR publications.portfolio <> excluded.portfolio
      OR publications.agent <> excluded.agent
    RETURNING revision
  `)
    .bind(+input.diary, +input.portfolio, +input.agent, Date.now(), input.id, input.draftVersion)
    .first<{ revision: number }>();
  if (result) return result;
  const unchanged = await env.DIARY_DB.prepare(`
    SELECT p.revision FROM publications AS p JOIN entries AS e ON e.id = p.entry_id
    WHERE p.entry_id = ?1 AND p.draft_version = ?2 AND e.draft_version = ?2
      AND p.snapshot IS NOT NULL AND (p.diary_slug IS NOT NULL) = ?3
      AND p.portfolio = ?4 AND p.agent = ?5
  `)
    .bind(input.id, input.draftVersion, +input.diary, +input.portfolio, +input.agent)
    .first<{ revision: number }>();
  if (!unchanged)
    throw new Error("The draft changed. Reopen the editor and review the latest version.");
  return unchanged;
}

export async function revokePublication(id: string, destination?: PublicationDestination) {
  await env.DIARY_DB.prepare(`
    UPDATE publications SET
      revision = revision + 1,
      diary_slug = CASE WHEN ?1 THEN NULL ELSE diary_slug END,
      portfolio = CASE WHEN ?2 THEN 0 ELSE portfolio END,
      agent = CASE WHEN ?3 THEN 0 ELSE agent END,
      snapshot = CASE
        WHEN (NOT ?1 AND diary_slug IS NOT NULL) OR (NOT ?2 AND portfolio) OR (NOT ?3 AND agent)
        THEN snapshot ELSE NULL END,
      published_at = ?4
    WHERE entry_id = ?5 AND ((?1 AND diary_slug IS NOT NULL) OR (?2 AND portfolio) OR (?3 AND agent))
  `)
    .bind(
      Number(!destination || destination === "diary"),
      Number(!destination || destination === "portfolio"),
      Number(!destination || destination === "agent"),
      Date.now(),
      id,
    )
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
