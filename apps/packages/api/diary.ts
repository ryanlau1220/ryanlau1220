import { type OpenAPI, oc } from "@orpc/contract";
import { knowledgeKinds, publicationDestinations } from "@workspace/api/diary-domain";
import { isPublicationId } from "@workspace/knowledge";
import { z } from "zod";
import { responseError } from "#http-errors";

export const diaryKnowledgeIndexPath = "/knowledge/index.md";
export const diaryKnowledgePrefix = "/knowledge/";
const id = z.string().refine(isPublicationId).meta({ format: "uuid" });
const revision = z.int().positive();
const text = z.string();
const optionalText = text.optional();
const empty = z.void();
const ok = z.object({ ok: z.boolean() });
const saved = z.object({ id, slug: text, draftVersion: revision });

const destinations = z.object({ diary: z.boolean(), portfolio: z.boolean(), agent: z.boolean() });
const settings = destinations.extend({
  draftVersion: revision,
  synchronizedAt: z.int().nullable(),
});
const link = z.object({ label: text, url: text });
const photo = z.object({ id, url: text, width: z.int(), height: z.int(), alt: text });
const kind = z.enum(Object.keys(knowledgeKinds) as (keyof typeof knowledgeKinds)[]);
const entry = z.object({
  id,
  slug: text,
  title: text,
  kind: kind.optional(),
  body: optionalText,
  eventName: text.nullable(),
  entryDate: text,
  takeaways: z.array(text),
  feeling: text,
  tags: z.array(text),
  links: z.array(link),
  photos: z.array(photo),
  owner: z.object({ draftVersion: revision, publication: settings.nullable() }).optional(),
});
export type DiaryEntry = z.infer<typeof entry>;
export type DiaryPhoto = z.infer<typeof photo>;
export type DiaryLink = z.infer<typeof link>;
export type PublicationSettings = z.infer<typeof destinations>;
export const diaryEntryInput = z.object({
  slug: optionalText,
  title: text,
  kind: kind.optional(),
  body: optionalText,
  eventName: optionalText,
  entryDate: text,
  takeaways: z.array(text).optional(),
  feeling: optionalText,
  tags: z.array(text).optional(),
  links: z.array(link).optional(),
});
const photoNotes = z.object({
  title: text,
  transcript: text,
  summary: text,
  terms: z.array(text),
});
const review = photoNotes.extend({ photoId: id, reviewedAt: z.int() });
export type PhotoNotes = z.infer<typeof photoNotes>;
export type PhotoReview = z.infer<typeof review>;
const ref = z.object({ id, draftVersion: revision });
const markdownRoute = {
  method: "GET" as const,
  tags: ["Diary"],
  spec: (operation: OpenAPI.OperationObject): OpenAPI.OperationObject => ({
    ...operation,
    responses: {
      ...operation.responses,
      ...(operation.responses?.[404] && {
        404: responseError("The concept is unavailable for public Diary access.", "text/markdown"),
      }),
      200: {
        description: "Open Knowledge Format Markdown",
        content: { "text/markdown": { schema: { type: "string" } } },
      },
    },
  }),
};
export const diaryPublicContract = {
  readDiaryKnowledgeIndex: oc
    .route({
      ...markdownRoute,
      path: diaryKnowledgeIndexPath,
      summary: "Read the approved Diary knowledge index",
    })
    .output(text),
  readDiaryKnowledge: oc
    .route({
      ...markdownRoute,
      path: "/knowledge/{id}.md",
      summary: "Read an approved Diary concept",
    })
    .errors({ NOT_FOUND: {} })
    .input(z.object({ id }))
    .output(text),
};
export const diaryAppContract = {
  loadDiary: oc
    .input(empty)
    .output(z.object({ entries: z.array(entry), viewer: z.object({ isOwner: z.boolean() }) })),
  loadAnalyticsToken: oc.input(empty).output(text.nullable()),
  loadSiteUrl: oc.input(empty).output(text),
  loadEntryMeta: oc.input(text).output(
    z
      .union([
        z.object({ privateDraft: z.literal(true) }),
        entry
          .pick({
            slug: true,
            title: true,
            eventName: true,
            entryDate: true,
            body: true,
            feeling: true,
            takeaways: true,
          })
          .extend({
            privateDraft: z.literal(false),
            siteUrl: text,
            updatedAt: z.int(),
          }),
      ])
      .nullable(),
  ),
  loadLoginState: oc
    .input(empty)
    .output(z.object({ configured: z.boolean(), isOwner: z.boolean() })),
  createEntry: oc.input(diaryEntryInput).output(saved),
  updateEntry: oc.input(diaryEntryInput.extend(ref.shape)).output(saved),
  publishEntry: oc.input(destinations.extend(ref.shape)).output(z.object({ revision })),
  unpublishEntry: oc
    .input(z.object({ id, destination: z.enum(publicationDestinations).optional() }))
    .output(ok),
  retryPublication: oc.input(id).output(z.object({ synchronizedAt: z.int().nullable() })),
  deleteEntry: oc.input(id).output(ok),
  uploadPhoto: oc.input(z.instanceof(FormData)).output(z.object({ id, draftVersion: revision })),
  deletePhoto: oc.input(ref).output(ok.extend({ draftVersion: revision.optional() })),
  loadPhotoReview: oc.input(id).output(review.nullable()),
  extractPhotoReview: oc.input(id).output(photoNotes),
  storePhotoReview: oc
    .input(
      z.object({
        photoId: id,
        notes: photoNotes,
        expected: z.int().positive().nullable(),
        generated: z.boolean(),
      }),
    )
    .output(review),
  signOut: oc.input(empty).output(ok),
};
