import { type ChatMessage, CONTEXT_MESSAGES, requestHistory } from "./conversation";

export const AG_UI_ENDPOINT = "/api/ag-ui";
export const PROGRESS_EVENT = "ryan.agent.progress";

interface RunIdentity {
  threadId: string;
  runId: string;
}

function isIdentity(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

export function readAgUiRun(value: unknown): RunIdentity | null {
  if (!value || typeof value !== "object") return null;
  const run = value as Partial<RunIdentity>;
  return isIdentity(run.threadId) && isIdentity(run.runId)
    ? { threadId: run.threadId, runId: run.runId }
    : null;
}

export function readAgUiInput(value: unknown) {
  const run = readAgUiRun(value);
  if (!run) return null;
  const input = value as {
    messages?: unknown;
    tools?: unknown;
    context?: unknown;
    forwardedProps?: { turnstileToken?: unknown; a2uiAction?: unknown };
  };
  if (
    !Array.isArray(input.messages) ||
    input.messages.length > CONTEXT_MESSAGES ||
    !input.messages.every((item) => item && typeof item === "object" && isIdentity(item.id)) ||
    new Set(input.messages.map(({ id }) => id)).size !== input.messages.length ||
    !Array.isArray(input.tools) ||
    input.tools.length ||
    !Array.isArray(input.context) ||
    input.context.length
  )
    return null;

  return {
    run,
    // The Worker still validates every role, message length, Turnstile token and A2UI action.
    payload: {
      messages: input.messages.map(({ role, content }) => ({ role, content })),
      turnstileToken: input.forwardedProps?.turnstileToken,
      ...(input.forwardedProps?.a2uiAction === undefined
        ? {}
        : { a2uiAction: input.forwardedProps.a2uiAction }),
    },
  };
}

export function buildAgUiInput(
  run: RunIdentity,
  history: ChatMessage[],
  turnstileToken: string,
  a2uiAction?: unknown,
) {
  const envelope = (messages: ChatMessage[]) => ({
    ...run,
    state: {},
    messages: messages.map((message, index) => ({ ...message, id: `message-${index + 1}` })),
    tools: [],
    context: [],
    forwardedProps: { turnstileToken, a2uiAction },
  });
  return envelope(requestHistory(history, turnstileToken, a2uiAction, envelope));
}
