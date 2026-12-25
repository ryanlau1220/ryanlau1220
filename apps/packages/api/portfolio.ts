import { oc } from "@orpc/contract";
import type { PortfolioNote } from "@workspace/knowledge";
import { z } from "zod";

export const guestbookPath = "/api/guestbook";
const entry = z.object({
  id: z.string(),
  author: z.string(),
  message: z.string(),
  createdAt: z.string(),
});
const realtime = z.object({ key: z.string(), cluster: z.string() });
const snapshot = z.object({
  enabled: z.boolean(),
  turnstileSiteKey: z.string().nullable(),
  realtime: realtime.nullable(),
  entries: z.array(entry),
});
export type GuestbookEntry = z.infer<typeof entry>;
export type GuestbookRealtimeConfig = z.infer<typeof realtime>;
export type GuestbookSnapshot = z.infer<typeof snapshot>;
const guestbookSubmission = z.object({
  author: z.string().optional(),
  message: z.string(),
  turnstileToken: z.string(),
  website: z.string().optional(),
});
export type SubmitGuestbookCommentInput = z.input<typeof guestbookSubmission>;
export const portfolioPublicContract = {
  loadGuestbook: oc
    .route({
      method: "GET",
      path: guestbookPath,
      tags: ["Portfolio"],
      summary: "Read the recent guestbook entries",
    })
    .output(snapshot),
  submitGuestbookComment: oc
    .route({
      method: "POST",
      path: guestbookPath,
      tags: ["Portfolio"],
      summary: "Submit a guestbook comment",
      description: "Requires a fresh Turnstile token and a same-origin request.",
    })
    .errors({
      BAD_REQUEST: {},
      FORBIDDEN: {},
      CONFLICT: {},
      PAYLOAD_TOO_LARGE: {},
      TOO_MANY_REQUESTS: {},
      SERVICE_UNAVAILABLE: {},
    })
    .input(guestbookSubmission)
    .output(z.object({ entry: entry.nullable() })),
};
export const portfolioAppContract = {
  loadPortfolioKnowledge: oc.output(
    z.array(
      z.object({
        id: z.string(),
        revision: z.int().positive(),
        title: z.string(),
        date: z.string(),
        summary: z.string(),
        diarySlug: z.string().nullable(),
      }) satisfies z.ZodType<PortfolioNote>,
    ),
  ),
};
