import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";

const migrations = new URL("../../migrations/", import.meta.url);
const migration = "0008_preserve_placeholder.sql";
const legacySchema = readdirSync(migrations)
  .filter((name) => name.endsWith(".sql") && name < migration)
  .sort()
  .map((name) => readFileSync(new URL(name, migrations), "utf8"));
const preservePlaceholder = readFileSync(new URL(migration, migrations), "utf8");
const placeholderId = "7a3c9e10-4b2d-4f6e-8a51-0c9d2e7b2026";
const placeholderSlug = "placeholder-event";

test("the migration preserves only the legacy placeholder and respects existing decisions", () => {
  for (const id of [placeholderId, "another-entry"]) {
    for (const slug of [placeholderSlug, "renamed-entry"]) {
      for (const existing of ["none", "approved", "revoked"]) {
        const scenario = `${id}/${slug}/${existing}`;
        const db = new DatabaseSync(":memory:");
        try {
          for (const sql of legacySchema) db.exec(sql);
          db.prepare("INSERT INTO entries (id, slug, title, entry_date) VALUES (?, ?, ?, ?)").run(
            id,
            slug,
            "Legacy page",
            "2026-11-18",
          );
          db.prepare(`INSERT INTO photos (id, entry_id, object_key, width, height)
            VALUES ('photo', ?, 'entries/photo.jpg', 1200, 630)`).run(id);
          if (existing !== "none") {
            db.prepare(`INSERT INTO publications
              (entry_id, revision, draft_version, diary_slug, portfolio, agent, snapshot, published_at)
              VALUES (?, 5, 1, ?, 0, 0, ?, 1)`).run(
              id,
              existing === "approved" ? slug : null,
              existing === "approved" ? '{"title":"Previously approved"}' : null,
            );
          }
          const read = () =>
            db
              .prepare("SELECT revision, diary_slug, portfolio, agent, snapshot FROM publications")
              .get();
          const before = read();
          db.exec(preservePlaceholder);
          const after = read();
          if (existing === "none" && id === placeholderId && slug === placeholderSlug) {
            expect(after, scenario).toMatchObject({
              revision: 1,
              diary_slug: slug,
              portfolio: 0,
              agent: 0,
            });
            expect(JSON.parse(String(after?.snapshot)), scenario).toMatchObject({
              id,
              slug,
              title: "Legacy page",
              photos: [{ url: "/photos/entries/photo.jpg", width: 1200, height: 630 }],
            });
          } else {
            expect(after, scenario).toEqual(before);
          }
          db.exec(preservePlaceholder);
          expect(read(), scenario).toEqual(after);
        } finally {
          db.close();
        }
      }
    }
  }
});
