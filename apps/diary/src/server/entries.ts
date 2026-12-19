import { asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { DiaryEntry } from "../lib/diary";
import { getDb } from "./db";
import { entries, photos, publications } from "./schema";

export function photoUrl(objectKey: string) {
  return `/photos/${objectKey}`;
}

type EntryRow = typeof entries.$inferSelect;
type PhotoRow = typeof photos.$inferSelect;
type Publication = typeof publications.$inferSelect;

function toDraft(
  row: EntryRow,
  photoRows: PhotoRow[],
  publication?: Pick<Publication, "draftVersion" | "diarySlug" | "agent" | "portfolio">,
): DiaryEntry & { updatedAt: number } {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    eventName: row.eventName,
    entryDate: row.entryDate,
    takeaways: row.takeaways,
    feeling: row.feeling,
    tags: row.tags,
    links: row.links,
    updatedAt: row.updatedAt.getTime(),
    owner: {
      draftVersion: row.draftVersion,
      publication: publication
        ? {
            draftVersion: publication.draftVersion,
            diary: publication.diarySlug !== null,
            portfolio: publication.portfolio,
            agent: publication.agent,
          }
        : null,
    },
    photos: photoRows.map((photo) => ({
      id: photo.id,
      url: photoUrl(photo.objectKey),
      width: photo.width,
      height: photo.height,
      alt: photo.alt,
    })),
  };
}

export async function readOwnerEntries() {
  const db = getDb();
  const [rows, photoRows] = await db.batch([
    db
      .select({
        entry: entries,
        publication: {
          entryId: publications.entryId,
          active: sql<number>`${publications.snapshot} IS NOT NULL`.as("publication_active"),
          draftVersion: sql<number>`${publications.draftVersion}`.as("publication_draft_version"),
          diarySlug: publications.diarySlug,
          agent: publications.agent,
          portfolio: publications.portfolio,
        },
      })
      .from(entries)
      .leftJoin(publications, eq(entries.id, publications.entryId))
      .orderBy(desc(entries.entryDate)),
    db.select().from(photos).orderBy(asc(photos.sortOrder), asc(photos.createdAt), asc(photos.id)),
  ]);
  const byEntry = new Map<string, PhotoRow[]>();
  for (const photo of photoRows) {
    const list = byEntry.get(photo.entryId) ?? [];
    list.push(photo);
    byEntry.set(photo.entryId, list);
  }
  return rows.map(({ entry, publication }) =>
    toDraft(entry, byEntry.get(entry.id) ?? [], publication?.active ? publication : undefined),
  );
}

/** Public readers always see the approved snapshot, even after the owner edits the draft. */
export async function readAllEntries() {
  const rows = await getDb()
    .select({ snapshot: publications.snapshot, publishedAt: publications.publishedAt })
    .from(publications)
    .where(isNotNull(publications.diarySlug))
    .all();
  return rows
    .flatMap(({ snapshot, publishedAt }) =>
      snapshot ? [{ ...snapshot, updatedAt: publishedAt }] : [],
    )
    .sort((first, second) => second.entryDate.localeCompare(first.entryDate));
}

export async function readEntryBySlug(slug: string) {
  const row = await getDb()
    .select({ snapshot: publications.snapshot, publishedAt: publications.publishedAt })
    .from(publications)
    .where(eq(publications.diarySlug, slug))
    .get();
  return row?.snapshot ? { ...row.snapshot, updatedAt: row.publishedAt } : null;
}

export async function ownerHasDraftSlug(slug: string) {
  return Boolean(
    await getDb().select({ id: entries.id }).from(entries).where(eq(entries.slug, slug)).get(),
  );
}
