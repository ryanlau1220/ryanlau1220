import { env } from "cloudflare:workers";
import { Buffer } from "node:buffer";
import { eq } from "drizzle-orm";
import { LIMITS } from "../lib/diary";
import { inspectPhoto } from "../lib/image-safety";
import { PHOTO_MODEL, photoModelRequest } from "../lib/photo-model";
import { type PhotoNotes, type PhotoReview, parsePhotoCompletion } from "../lib/photo-notes";
import { getDb } from "./db";
import { photoNotes, photos } from "./schema";

export async function extractPhotoNotes(photoId: string, requestSignal: AbortSignal) {
  const { AI, PHOTO_EXTRACTION_RATE_LIMIT: rateLimiter }: DiaryRuntimeEnv = env;
  if (!AI || !rateLimiter || env.DIARY_ALLOW_PROVIDER_CALLS === "false")
    throw new Error("Photo extraction is unavailable here.");
  const photo = await getDb()
    .select({ key: photos.objectKey })
    .from(photos)
    .where(eq(photos.id, photoId))
    .get();
  if (!photo) throw new Error("That photo is no longer in the draft.");
  if (!(await rateLimiter.limit({ key: "diary-owner" })).success) {
    throw new Error("Photo extraction is temporarily rate limited. Try again shortly.");
  }
  const object = await env.PHOTOS.get(photo.key);
  if (!object || object.size > LIMITS.photoBytes)
    throw new Error("The source photo is unavailable.");
  const image = Buffer.from(await object.arrayBuffer());
  const info = inspectPhoto(image);
  if (!info || info.hasMetadata || Math.max(info.width, info.height) > LIMITS.photoEdge) {
    throw new Error("The source photo is outside the extraction limits.");
  }

  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(25_000)]);
  try {
    const result = await AI.run(
      PHOTO_MODEL,
      photoModelRequest(`data:image/${info.format};base64,${image.toString("base64")}`),
      { signal },
    );
    signal.throwIfAborted();
    return parsePhotoCompletion(result);
  } catch {
    if (signal.aborted) throw new Error("Photo extraction was canceled or timed out.");
    throw new Error(
      "Photo extraction could not prepare reviewable notes. The photo is still saved.",
    );
  }
}

export async function readPhotoReview(photoId: string): Promise<PhotoReview | null> {
  const row = await getDb().select().from(photoNotes).where(eq(photoNotes.photoId, photoId)).get();
  if (!row) return null;
  const { title, transcript, summary, terms, reviewedAt } = row;
  return { photoId, title, transcript, summary, terms, reviewedAt };
}

export async function savePhotoReview(
  photoId: string,
  notes: PhotoNotes,
  expected: number | null,
  generated: boolean,
) {
  const reviewedAt = Math.max(Date.now(), (expected ?? 0) + 1);
  const result = await env.DIARY_DB.prepare(`
    INSERT INTO photo_notes (photo_id, title, transcript, summary, terms, model, reviewed_at)
    SELECT id, ?2, ?3, ?4, ?5, ?6, ?7 FROM photos WHERE id = ?1
      AND (?8 IS NULL OR EXISTS (SELECT 1 FROM photo_notes WHERE photo_id = ?1 AND reviewed_at = ?8))
    ON CONFLICT(photo_id) DO UPDATE SET title = excluded.title, transcript = excluded.transcript,
      summary = excluded.summary, terms = excluded.terms, reviewed_at = excluded.reviewed_at,
      model = CASE WHEN excluded.model = 'owner' THEN photo_notes.model ELSE excluded.model END
    WHERE photo_notes.reviewed_at = ?8
    RETURNING reviewed_at
  `)
    .bind(
      photoId,
      notes.title,
      notes.transcript,
      notes.summary,
      JSON.stringify(notes.terms),
      generated ? PHOTO_MODEL : "owner",
      reviewedAt,
      expected,
    )
    .first<number>("reviewed_at");
  if (result === null)
    throw new Error("The photo or its review changed. Open it again to continue.");
  return { photoId, ...notes, reviewedAt: result };
}
