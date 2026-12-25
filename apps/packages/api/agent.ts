import { oc } from "@orpc/contract";
import {
  agentAgUiPath,
  agentChatPath,
  agentConfigPath,
  CONTEXT_MESSAGES,
  MAX_BODY_BYTES,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGES,
  runIdPattern,
} from "@workspace/api/agent-protocol";
import { isPublicationId } from "@workspace/knowledge";
import { z } from "zod";
import { responseError } from "#http-errors";

const identifier = z.string().regex(runIdPattern);
const message = z.object({
  role: z.enum(["user", "assistant"]),
  content: z
    .string()
    .max(MAX_MESSAGE_CHARS)
    .refine((value) => !!value.trim()),
});
const token = z.string().min(1).max(2048);
export const askAction = z.object({
  version: z.literal("1.0"),
  action: z.object({
    name: z.literal("ask"),
    surfaceId: z.literal("answer"),
    sourceComponentId: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
    timestamp: z.string().refine((value) => Number.isFinite(Date.parse(value))),
    context: z.object({ question: z.string().max(160) }),
  }),
});
export type ChatMessage = z.infer<typeof message>;
export type A2uiAction = z.infer<typeof askAction>;
export const agentMessages = z
  .array(message)
  .min(1)
  .max(MAX_MESSAGES)
  .refine((items) => items.at(-1)?.role === "user");
export const agentChatInput = z.object({
  messages: agentMessages,
  turnstileToken: token,
  a2uiAction: askAction.optional(),
});
export type AgentChatInput = (typeof agentChatInput)["_output"];
export const agentChatEnvelope = z.object({ messages: agentMessages });
export const agentRunIdentity = z.object({ threadId: identifier, runId: identifier });
export const agentAgUiInput = agentRunIdentity.extend({
  state: z.record(z.string(), z.unknown()).optional(),
  messages: z
    .array(message.extend({ id: identifier }))
    .min(1)
    .max(CONTEXT_MESSAGES)
    .refine(
      (items) =>
        items.at(-1)?.role === "user" && new Set(items.map(({ id }) => id)).size === items.length,
    ),
  tools: z.tuple([]),
  context: z.tuple([]),
  forwardedProps: z.object({ turnstileToken: token, a2uiAction: askAction.optional() }),
});
export type AgentAgUiInput = z.infer<typeof agentAgUiInput>;
// Admission validates the transport structure first so invalid Turnstile tokens keep their 403.
export const agentAgUiEnvelope = agentAgUiInput.extend({
  messages: z
    .array(z.object({ id: identifier, role: z.unknown(), content: z.unknown() }))
    .max(CONTEXT_MESSAGES)
    .refine((items) => new Set(items.map(({ id }) => id)).size === items.length),
  state: z.unknown().optional(),
  forwardedProps: z
    .object({ turnstileToken: z.unknown().optional(), a2uiAction: z.unknown().optional() })
    .optional(),
});
const citation = z.object({
  id: z.string(),
  title: z.string(),
  section: z.string(),
  url: z.string(),
});
const evidence = citation.extend({
  content: z.string(),
  hash: z.string(),
  publication: z
    .object({ id: z.string().refine(isPublicationId), revision: z.int().positive() })
    .optional(),
});
export const a2uiMessage = z.union([
  z.object({
    version: z.literal("1.0"),
    createSurface: z.object({ surfaceId: z.string(), catalogId: z.string() }),
  }),
  z.object({
    version: z.literal("1.0"),
    updateDataModel: z.object({
      surfaceId: z.string(),
      path: z.string(),
      value: z.object({ answer: z.string() }),
    }),
  }),
  z.object({
    version: z.literal("1.0"),
    updateComponents: z.object({
      surfaceId: z.string(),
      components: z.array(z.record(z.string(), z.unknown())),
    }),
  }),
]);
export const agentAnswer = z.object({
  answer: z.string(),
  citations: z.array(citation),
  evidence: z.array(evidence),
  a2ui: z.array(a2uiMessage),
  model: z.string(),
  elapsedMs: z.number(),
  grounded: z.boolean(),
  events: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      label: z.string(),
      status: z.enum(["started", "completed", "failed"]),
      elapsedMs: z.number().optional(),
      detail: z.string().optional(),
    }),
  ),
});
export const citationRef = z.object({
  id: z.string().refine(isPublicationId).meta({ format: "uuid" }),
  revision: z.int().positive(),
});
const errors = {
  BAD_REQUEST: {},
  FORBIDDEN: {},
  PAYLOAD_TOO_LARGE: {},
  UNSUPPORTED_MEDIA_TYPE: {},
  TOO_MANY_REQUESTS: {},
  SERVICE_UNAVAILABLE: {},
};
const chatErrors = {
  400: responseError("The chat request is invalid."),
  403: responseError("A same-origin request with a verified Turnstile token is required."),
  405: responseError("Use POST for chat requests."),
  413: responseError("The request exceeds the body size limit."),
  415: responseError("The request must use JSON."),
  429: responseError("The request exceeded the chat rate limit."),
  503: responseError("The Agent or verification provider is temporarily unavailable."),
};
const stream = { "text/event-stream": { schema: { type: "string" as const } } };
export const agentPublicContract = {
  getAgentConfig: oc
    .route({
      method: "GET",
      path: agentConfigPath,
      tags: ["Agent"],
      summary: "Read the public Agent configuration",
    })
    .output(z.object({ turnstileSiteKey: z.string() })),
  answerAgentChat: oc
    .route({
      method: "POST",
      path: agentChatPath,
      tags: ["Agent"],
      summary: "Run a same-origin Agent chat",
      spec: (operation) => {
        const success = operation.responses?.[200];
        return {
          ...operation,
          responses: {
            ...chatErrors,
            200: {
              description: "Validated answer as JSON or server-sent events, selected by Accept.",
              content: { ...(success && "content" in success ? success.content : {}), ...stream },
            },
          },
        };
      },
    })
    .errors(errors)
    .input(agentChatInput)
    .output(agentAnswer),
  runAgentChat: oc
    .route({
      method: "POST",
      path: agentAgUiPath,
      tags: ["Agent"],
      summary: "Run a same-origin AG-UI chat",
      description: `Send a fresh Turnstile token. The body is limited to ${MAX_BODY_BYTES} bytes and client tools and context must be empty.`,
      spec: (operation) => ({
        ...operation,
        responses: {
          ...chatErrors,
          200: {
            description: "AG-UI server-sent events with progress and a validated answer snapshot.",
            content: stream,
          },
        },
      }),
    })
    .errors(errors)
    .input(agentAgUiInput)
    .output(agentAnswer),
  readAgentDiarySource: oc
    .route({
      method: "GET",
      path: "/api/sources/diary/{id}/{revision}",
      tags: ["Agent"],
      summary: "Read a current Diary revision cited by Agent",
      spec: (operation) => ({
        ...operation,
        responses: {
          404: responseError("The revision is unavailable for Agent access.", "text/plain"),
          503: responseError("Diary is temporarily unavailable.", "text/plain"),
          200: {
            description: "The currently approved citation.",
            content: { "text/plain": { schema: { type: "string" } } },
          },
        },
      }),
    })
    .errors({ NOT_FOUND: {}, SERVICE_UNAVAILABLE: {} })
    .input(citationRef)
    .output(z.string()),
};
