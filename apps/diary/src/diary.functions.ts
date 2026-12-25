import { env } from "cloudflare:workers";
import { createServerFn } from "@tanstack/react-start";
import { getRequest, getRequestHeaders } from "@tanstack/react-start/server";
import { isPublicationId } from "@workspace/knowledge";
import { and, eq, max, ne, sql } from "drizzle-orm";
import {
  type DiaryEntry,
  EntryValidationError,
  LIMITS,
  PUBLICATION_DESTINATIONS,
  type PublicationDestination,
  parseEntryInput,
} from "./lib/diary";
import { inspectPhoto } from "./lib/image-safety";
import { parsePhotoNotes } from "./lib/photo-notes";
import { siteOrigin } from "./lib/seo";
import { getAuth, isAuthConfigured, isOwnerRequest } from "./server/auth";
import { getDb } from "./server/db";
import {
  ownerHasDraftSlug,
  readAllEntries,
  readEntryBySlug,
  readOwnerEntries,
} from "./server/entries";
import { schedulePublicationSync, synchronizePublication } from "./server/knowledge-sync";
import { schedulePhotoCleanup } from "./server/photo-cleanup";
import { extractPhotoNotes, readPhotoReview, savePhotoReview } from "./server/photo-enrichment";
import { approvePublication, parsePublicationInput, revokePublication } from "./server/publication";
import { entries, knowledgeDocuments, photos, publications } from "./server/schema";

export interface DiaryViewer {
  isOwner: boolean;
}

function assertSameOrigin() {
  const request = getRequest();
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    throw new Error("Requests must come from this site.");
  }
}

async function requireOwner() {
  assertSameOrigin();
  if (!(await isOwnerRequest(getRequestHeaders()))) throw new Error("Not found.");
}

function readableError(error: unknown): never {
  if (error instanceof EntryValidationError) throw new Error(error.message);
  const message = error instanceof Error ? error.message : "";
  if (/UNIQUE constraint failed: entries\.slug/i.test(message)) {
    throw new Error("Another entry already uses that link name.");
  }
  if (/UNIQUE constraint failed: publications\.diary_slug/i.test(message)) {
    throw new Error("Another published page is using that link name.");
  }
  throw error;
}

// ---------------------------------------------------------------------------
// Public reads
// ---------------------------------------------------------------------------

export const loadDiary = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ entries: DiaryEntry[]; viewer: DiaryViewer }> => {
    const isOwner = await isOwnerRequest(getRequestHeaders());
    const diaryEntries = isOwner ? await readOwnerEntries() : await readAllEntries();
    return { entries: diaryEntries, viewer: { isOwner } };
  },
);

export const loadAnalyticsToken = createServerFn({ method: "GET" }).handler(
  () => env.CF_ANALYTICS_TOKEN?.trim() || null,
);

export const loadSiteUrl = createServerFn({ method: "GET" }).handler(() =>
  siteOrigin(env.SITE_URL, getRequest().url),
);

export const loadEntryMeta = createServerFn({ method: "GET" })
  .validator((slug: string) => String(slug).slice(0, LIMITS.slug))
  .handler(async ({ data: slug }) => {
    const entry = await readEntryBySlug(slug);
    if (!entry) {
      if (!(await isOwnerRequest(getRequestHeaders())) || !(await ownerHasDraftSlug(slug)))
        return null;
      return { privateDraft: true } as const;
    }
    return {
      privateDraft: false,
      siteUrl: siteOrigin(env.SITE_URL, getRequest().url),
      slug: entry.slug,
      title: entry.title,
      eventName: entry.eventName,
      entryDate: entry.entryDate,
      body: entry.body?.slice(0, 180),
      feeling: entry.feeling,
      takeaways: entry.takeaways,
      updatedAt: entry.updatedAt,
    };
  });

export const loadLoginState = createServerFn({ method: "GET" }).handler(async () => ({
  configured: isAuthConfigured(),
  isOwner: await isOwnerRequest(getRequestHeaders()),
}));

// ---------------------------------------------------------------------------
// Owner-only writes
// ---------------------------------------------------------------------------

export const createEntry = createServerFn({ method: "POST" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => {
    await requireOwner();
    try {
      const input = parseEntryInput(data);
      const now = new Date();
      const id = crypto.randomUUID();
      await getDb()
        .insert(entries)
        .values({
          id,
          ...input,
          eventName: input.eventName || null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      return { id, slug: input.slug, draftVersion: 1 };
    } catch (error) {
      readableError(error);
    }
  });

export const updateEntry = createServerFn({ method: "POST" })
  .validator((data: unknown) => data as { id?: unknown } & Record<string, unknown>)
  .handler(async ({ data }) => {
    await requireOwner();
    const id = typeof data?.id === "string" ? data.id : "";
    try {
      const input = parseEntryInput(data);
      const db = getDb();
      const clash = await db
        .select({ id: entries.id })
        .from(entries)
        .where(and(eq(entries.slug, input.slug), ne(entries.id, id)))
        .get();
      if (clash) throw new Error("Another entry already uses that link name.");
      const draftVersion = data.draftVersion;
      if (typeof draftVersion !== "number" || !Number.isSafeInteger(draftVersion)) {
        throw new Error("Reopen the editor to load the latest draft.");
      }
      const result = await db
        .update(entries)
        .set({
          ...input,
          eventName: input.eventName || null,
          updatedAt: new Date(),
          draftVersion: sql`${entries.draftVersion} + 1`,
        })
        .where(and(eq(entries.id, id), eq(entries.draftVersion, draftVersion)))
        .returning({ draftVersion: entries.draftVersion })
        .all();
      if (result.length === 0)
        throw new Error("The draft changed. Reopen the editor to load the latest version.");
      return { id, slug: input.slug, draftVersion: result[0].draftVersion };
    } catch (error) {
      readableError(error);
    }
  });

export const publishEntry = createServerFn({ method: "POST" })
  .validator((input: unknown) => input)
  .handler(async ({ data }) => {
    await requireOwner();
    try {
      const publication = parsePublicationInput(data);
      const result = await approvePublication(publication);
      schedulePublicationSync(publication.id);
      schedulePhotoCleanup(publication.id);
      return result;
    } catch (error) {
      readableError(error);
    }
  });

export const unpublishEntry = createServerFn({ method: "POST" })
  .validator((input: unknown) => input as { id?: string; destination?: PublicationDestination })
  .handler(async ({ data }) => {
    await requireOwner();
    if (
      typeof data?.id !== "string" ||
      (data.destination !== undefined && !PUBLICATION_DESTINATIONS.includes(data.destination))
    ) {
      throw new Error("Choose a publication destination.");
    }
    await revokePublication(data.id, data.destination);
    schedulePublicationSync(data.id);
    schedulePhotoCleanup(data.id);
    return { ok: true };
  });

export const retryPublication = createServerFn({ method: "POST" })
  .validator((id: unknown) => String(id))
  .handler(async ({ data: id }) => {
    await requireOwner();
    await synchronizePublication(id);
    const synced = await getDb()
      .select({ synchronizedAt: knowledgeDocuments.synchronizedAt })
      .from(knowledgeDocuments)
      .innerJoin(
        publications,
        and(
          eq(publications.entryId, id),
          eq(knowledgeDocuments.entryId, publications.entryId),
          eq(knowledgeDocuments.revision, publications.revision),
        ),
      )
      .get();
    return { synchronizedAt: synced?.synchronizedAt ?? null };
  });

export const deleteEntry = createServerFn({ method: "POST" })
  .validator((id: unknown) => String(id))
  .handler(async ({ data: id }) => {
    await requireOwner();
    await getDb().delete(entries).where(eq(entries.id, id)).run();
    schedulePublicationSync(id);
    schedulePhotoCleanup(id);
    return { ok: true };
  });

export const uploadPhoto = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected form data.");
    return data;
  })
  .handler(async ({ data }) => {
    await requireOwner();
    const entryId = String(data.get("entryId") ?? "");
    const alt = String(data.get("alt") ?? "")
      .trim()
      .slice(0, LIMITS.photoAlt);
    const width = Number(data.get("width"));
    const height = Number(data.get("height"));
    const file = data.get("file");
    if (!(file instanceof File)) throw new Error("Choose a photo to upload.");
    if (file.size > LIMITS.photoBytes) throw new Error("Photos must be 8 MB or smaller.");
    if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0)) {
      throw new Error("Photo size is missing.");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = inspectPhoto(bytes);
    if (
      !info ||
      Math.max(info.width, info.height) > LIMITS.photoEdge ||
      info.width !== width ||
      info.height !== height
    ) {
      throw new Error("Choose a valid JPEG or WebP within the photo size limit.");
    }
    const { format } = info;
    if (info.hasMetadata) {
      throw new Error("This photo still contains metadata. Re-export it without location data.");
    }

    const db = getDb();
    const entry = await db
      .select({ id: entries.id })
      .from(entries)
      .where(eq(entries.id, entryId))
      .get();
    if (!entry) throw new Error("That entry no longer exists.");

    const id = crypto.randomUUID();
    const objectKey = `entries/${entryId}/${id}.${format === "jpeg" ? "jpg" : "webp"}`;
    await env.PHOTOS.put(objectKey, bytes, {
      httpMetadata: {
        contentType: `image/${format}`,
      },
    });
    const last = await db
      .select({ value: max(photos.sortOrder) })
      .from(photos)
      .where(eq(photos.entryId, entryId))
      .get();
    try {
      const [, [updated]] = await db.batch([
        db.insert(photos).values({
          id,
          entryId,
          objectKey,
          width,
          height,
          alt,
          sortOrder: (last?.value ?? -1) + 1,
        }),
        db
          .update(entries)
          .set({ updatedAt: new Date(), draftVersion: sql`${entries.draftVersion} + 1` })
          .where(eq(entries.id, entryId))
          .returning({ draftVersion: entries.draftVersion }),
      ]);
      return { id, draftVersion: updated.draftVersion };
    } catch (error) {
      // A retry must not delete an object whose row was committed before a transport error.
      const saved = await db.select({ id: photos.id }).from(photos).where(eq(photos.id, id)).get();
      if (!saved) await env.PHOTOS.delete(objectKey);
      throw error;
    }
  });

export const deletePhoto = createServerFn({ method: "POST" })
  .validator((input: unknown) => input as { id?: unknown; draftVersion?: unknown })
  .handler(async ({ data }) => {
    await requireOwner();
    const id = typeof data?.id === "string" ? data.id : "";
    const draftVersion = data?.draftVersion;
    if (typeof draftVersion !== "number" || !Number.isSafeInteger(draftVersion)) {
      throw new Error("Reopen the editor to load the latest draft.");
    }
    const db = getDb();
    const photo = await db
      .select({ entryId: photos.entryId })
      .from(photos)
      .where(eq(photos.id, id))
      .get();
    if (!photo) return { ok: true };
    const [removed, [updated]] = await db.batch([
      db
        .delete(photos)
        .where(
          and(
            eq(photos.id, id),
            sql`EXISTS (
          SELECT 1 FROM entries WHERE id = ${photos.entryId} AND draft_version = ${draftVersion}
        )`,
          ),
        )
        .returning({ id: photos.id }),
      db
        .update(entries)
        .set({ updatedAt: new Date(), draftVersion: sql`${entries.draftVersion} + 1` })
        .where(and(eq(entries.id, photo.entryId), sql`changes() > 0`))
        .returning({ draftVersion: entries.draftVersion }),
    ]);
    if (!removed.length)
      throw new Error("The draft changed. Reopen the editor to load the latest version.");
    schedulePhotoCleanup(photo.entryId);
    return { ok: true, draftVersion: updated?.draftVersion };
  });

export const loadPhotoReview = createServerFn({ method: "GET" })
  .validator((id: unknown) => id)
  .handler(async ({ data }) => {
    await requireOwner();
    if (!isPublicationId(data)) throw new Error("Choose a saved photo.");
    return readPhotoReview(data);
  });

export const extractPhotoReview = createServerFn({ method: "POST" })
  .validator((id: unknown) => id)
  .handler(async ({ data }) => {
    await requireOwner();
    if (!isPublicationId(data)) throw new Error("Choose a saved photo.");
    return extractPhotoNotes(data, getRequest().signal);
  });

export const storePhotoReview = createServerFn({ method: "POST" })
  .validator(
    (input: unknown) =>
      input as { photoId?: unknown; notes?: unknown; expected?: unknown; generated?: unknown },
  )
  .handler(async ({ data }) => {
    await requireOwner();
    const expected = data?.expected;
    if (
      !isPublicationId(data?.photoId) ||
      (expected !== null &&
        (typeof expected !== "number" || !Number.isSafeInteger(expected) || expected <= 0)) ||
      typeof data.generated !== "boolean"
    ) {
      throw new Error("Choose a saved photo and review its notes.");
    }
    return savePhotoReview(data.photoId, parsePhotoNotes(data.notes), expected, data.generated);
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  assertSameOrigin();
  await getAuth().api.signOut({ headers: getRequestHeaders() });
  return { ok: true };
});
