import { oc } from "@orpc/contract";
import type { PortfolioNote } from "@workspace/knowledge";
import { z } from "zod";

export const guestbookPath = "/api/guestbook";
export const guestbookRealtimePath = "/api/guestbook/live";
export const contactPath = "/api/contact";
const entry = z.object({
  id: z.string(),
  author: z.string(),
  message: z.string(),
  createdAt: z.string(),
});
const realtime = z.object({ path: z.literal(guestbookRealtimePath) });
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
export const contactSubmission = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  message: z.string().trim().min(1).max(5000),
  turnstileToken: z.string().min(1).max(2048),
  website: z.string().max(200).optional(),
});
export const portfolioPublicContract = {
  submitContact: oc
    .route({
      method: "POST",
      path: contactPath,
      tags: ["Portfolio"],
      summary: "Send a message from the contact form",
      description: "Requires a fresh Turnstile token and a same-origin request.",
    })
    .errors({
      BAD_REQUEST: {},
      FORBIDDEN: {},
      PAYLOAD_TOO_LARGE: {},
      TOO_MANY_REQUESTS: {},
      SERVICE_UNAVAILABLE: {},
    })
    .input(contactSubmission)
    .output(z.object({ success: z.literal(true) })),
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
