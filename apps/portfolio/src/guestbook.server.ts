import { env } from "cloudflare:workers";
import { createHash } from "node:crypto";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { implement, ORPCError } from "@orpc/server";
import { BodyLimitPlugin } from "@orpc/server/fetch";
import {
  type GuestbookEntry,
  type GuestbookSnapshot,
  guestbookPath,
  guestbookRealtimePath,
  portfolioPublicContract,
  type SubmitGuestbookCommentInput,
} from "@workspace/api/portfolio";
import { guestbookRoom } from "./server/guestbook-room";
import { verifyTurnstile } from "./server/turnstile";

const MAX_AUTHOR_LENGTH = 40;
const MAX_MESSAGE_WORDS = 100;
const MAX_MESSAGE_CHARACTERS = 1_000;
const MAX_RECENT_MESSAGES = 18;
const TEN_MINUTES = 10 * 60 * 1000;
const ONE_DAY = 24 * 60 * 60 * 1000;
const URL_OR_MARKUP_PATTERN = /(?:https?:\/\/|www\.|<\/?[a-z][^>]*>)/i;

interface CountRow {
  count: number;
}

function normalizeSingleLine(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeMessage(value: string) {
  return value
    .trim()
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function countWords(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function containsDisallowedControlCharacter(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return (
      (code >= 0 && code <= 8) ||
      (code >= 11 && code <= 12) ||
      (code >= 14 && code <= 31) ||
      code === 127
    );
  });
}

function getRuntimeConfig() {
  const database = env.VISITOR_LOG_DB;
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  const secretKey = env.TURNSTILE_SECRET_KEY?.trim();
  const rateLimitSalt = env.VISITOR_LOG_RATE_LIMIT_SALT?.trim();

  return {
    database,
    siteKey,
    secretKey,
    rateLimitSalt,
    enabled: Boolean(
      database && siteKey && secretKey && rateLimitSalt && env.VISITOR_LOG_HOSTNAME?.trim(),
    ),
    realtime: env.GUESTBOOK_ROOM ? ({ path: guestbookRealtimePath } as const) : null,
  };
}

function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (origin && origin !== new URL(request.url).origin) {
    throw new ORPCError("FORBIDDEN", { message: "Guestbook requests must come from this site." });
  }
}

function readCommentSubmission(data: SubmitGuestbookCommentInput) {
  const rawAuthor = typeof data.author === "string" ? data.author : "";
  const rawMessage = typeof data.message === "string" ? data.message : "";
  const turnstileToken = typeof data.turnstileToken === "string" ? data.turnstileToken.trim() : "";
  const website = typeof data.website === "string" ? data.website.trim() : "";
  const author = normalizeSingleLine(rawAuthor) || "Anonymous";
  const message = normalizeMessage(rawMessage);

  if (website) return { isBot: true as const };
  if (author.length > MAX_AUTHOR_LENGTH) {
    throw new ORPCError("BAD_REQUEST", {
      message: `Name must be ${MAX_AUTHOR_LENGTH} characters or fewer.`,
    });
  }
  if (!message) {
    throw new ORPCError("BAD_REQUEST", { message: "Write a comment before posting." });
  }
  if (message.length > MAX_MESSAGE_CHARACTERS) {
    throw new ORPCError("BAD_REQUEST", { message: "Your comment is too long." });
  }
  if (countWords(message) > MAX_MESSAGE_WORDS) {
    throw new ORPCError("BAD_REQUEST", {
      message: `Comments can contain up to ${MAX_MESSAGE_WORDS} words.`,
    });
  }
  if (containsDisallowedControlCharacter(message) || URL_OR_MARKUP_PATTERN.test(message)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Comments cannot contain links, HTML, or control characters.",
    });
  }
  if (!turnstileToken) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Please complete the verification before posting.",
    });
  }

  return { isBot: false as const, author, message, turnstileToken };
}

function getVisitorHash(request: Request, salt: string) {
  const visitorIp = request.headers.get("CF-Connecting-IP") || "unknown";
  const userAgent = request.headers.get("user-agent") || "unknown";

  return createHash("sha256").update(`${salt}:${visitorIp}:${userAgent}`).digest("hex");
}

async function assertRateLimit(
  database: NonNullable<typeof env.VISITOR_LOG_DB>,
  visitorHash: string,
  message: string,
  now: number,
) {
  const [recent, daily, duplicate] = await Promise.all([
    database
      .prepare(
        "SELECT COUNT(*) AS count FROM visitor_log_entries WHERE visitor_hash = ? AND created_at_ms >= ?",
      )
      .bind(visitorHash, now - TEN_MINUTES)
      .first<CountRow>(),
    database
      .prepare(
        "SELECT COUNT(*) AS count FROM visitor_log_entries WHERE visitor_hash = ? AND created_at_ms >= ?",
      )
      .bind(visitorHash, now - ONE_DAY)
      .first<CountRow>(),
    database
      .prepare(
        "SELECT id FROM visitor_log_entries WHERE visitor_hash = ? AND message = ? AND created_at_ms >= ? LIMIT 1",
      )
      .bind(visitorHash, message, now - ONE_DAY)
      .first<{ id: string }>(),
  ]);

  if ((recent?.count ?? 0) >= 2) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Please wait a few minutes before posting another comment.",
    });
  }
  if ((daily?.count ?? 0) >= 6) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "You have reached today’s comment limit. Please come back tomorrow.",
    });
  }
  if (duplicate) {
    throw new ORPCError("CONFLICT", { message: "That comment has already been posted." });
  }
}

const procedures = implement({
  loadGuestbook: portfolioPublicContract.loadGuestbook,
  submitGuestbookComment: portfolioPublicContract.submitGuestbookComment,
}).$context<{ request: Request }>();

export const loadGuestbookProcedure = procedures.loadGuestbook.handler(
  async (): Promise<GuestbookSnapshot> => {
    const config = getRuntimeConfig();
    if (!config.enabled || !config.database) {
      return { enabled: false, turnstileSiteKey: null, realtime: null, entries: [] };
    }

    const result = await config.database
      .prepare(
        "SELECT id, author, message, created_at AS createdAt FROM visitor_log_entries ORDER BY created_at_ms DESC LIMIT ?",
      )
      .bind(MAX_RECENT_MESSAGES)
      .all<GuestbookEntry>();

    return {
      enabled: true,
      turnstileSiteKey: config.siteKey || null,
      realtime: config.realtime,
      entries: result.results,
    };
  },
);

export const submitGuestbookProcedure = procedures.submitGuestbookComment.handler(
  async ({ input: data, context: { request } }): Promise<{ entry: GuestbookEntry | null }> => {
    assertSameOrigin(request);
    const config = getRuntimeConfig();
    if (!config.enabled || !(config.database && config.secretKey && config.rateLimitSalt)) {
      throw new ORPCError("SERVICE_UNAVAILABLE", { message: "Guestbook is not configured yet." });
    }

    const submission = readCommentSubmission(data);
    if (submission.isBot) return { entry: null };

    await verifyTurnstile(
      request,
      submission.turnstileToken,
      config.secretKey,
      "visitor-log",
      env.VISITOR_LOG_HOSTNAME,
    );

    const now = Date.now();
    const visitorHash = getVisitorHash(request, config.rateLimitSalt);
    await assertRateLimit(config.database, visitorHash, submission.message, now);

    const entry: GuestbookEntry = {
      id: crypto.randomUUID(),
      author: submission.author,
      message: submission.message,
      createdAt: new Date(now).toISOString(),
    };
    const writeResult = await config.database
      .prepare(
        "INSERT INTO visitor_log_entries (id, author, message, created_at, created_at_ms, visitor_hash) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(entry.id, entry.author, entry.message, entry.createdAt, now, visitorHash)
      .run();

    if (!writeResult.success)
      throw new ORPCError("SERVICE_UNAVAILABLE", {
        message: "Your comment could not be saved. Please try again.",
      });

    try {
      await guestbookRoom()?.publish(entry);
    } catch {
      // The comment is durable in D1 even if live delivery is unavailable.
    }
    return { entry };
  },
);

const guestbookHandler = new OpenAPIHandler(
  procedures.router({
    loadGuestbook: loadGuestbookProcedure,
    submitGuestbookComment: submitGuestbookProcedure,
  }),
  { plugins: [new BodyLimitPlugin({ maxBodySize: 16_000 })] },
);

export async function handleGuestbook(request: Request) {
  const url = new URL(request.url);
  if (url.pathname !== guestbookPath) return;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (request.method === "POST" && request.headers.get("origin") !== url.origin) {
    return Response.json(
      new ORPCError("FORBIDDEN", {
        message: "Guestbook requests must come from this site.",
      }).toJSON(),
      { status: 403, headers },
    );
  }
  const handled = await guestbookHandler.handle(request, { context: { request } });
  if (!handled.matched)
    return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, POST" } });
  const response = new Response(handled.response.body, handled.response);
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}
