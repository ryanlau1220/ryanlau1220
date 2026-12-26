import type { ChatMessage } from "@workspace/api/agent";
import { runIdPattern } from "@workspace/api/agent-protocol";
import { requestHistory } from "./conversation";

export { agentAgUiPath as AG_UI_ENDPOINT } from "@workspace/api/agent-protocol";
export const PROGRESS_EVENT = "agent.progress";

interface RunIdentity {
  threadId: string;
  runId: string;
}

export function readAgUiRun(value: unknown): RunIdentity | null {
  if (!value || typeof value !== "object") return null;
  const { threadId, runId } = value as Partial<RunIdentity>;
  return typeof threadId === "string" &&
    typeof runId === "string" &&
    runIdPattern.test(threadId) &&
    runIdPattern.test(runId)
    ? { threadId, runId }
    : null;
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
