-- Keep the existing public seed visible on Diary when publication switches to snapshots.
INSERT INTO publications (
  entry_id, revision, draft_version, diary_slug, portfolio, agent, snapshot, published_at
)
SELECT id, 1, draft_version, slug, 0, 0,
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
  ), CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM entries
WHERE id = '7a3c9e10-4b2d-4f6e-8a51-0c9d2e7b2026'
  AND slug = 'placeholder-event'
ON CONFLICT(entry_id) DO NOTHING;
