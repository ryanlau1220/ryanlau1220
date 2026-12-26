import type { ChatMessage } from "@workspace/api/agent";

export type { ChatMessage } from "@workspace/api/agent";

import { CONTEXT_MESSAGES, MAX_BODY_BYTES, MAX_MESSAGE_CHARS } from "@workspace/api/agent-protocol";

export {
  CONTEXT_MESSAGES,
  MAX_BODY_BYTES,
  MAX_MESSAGE_CHARS,
} from "@workspace/api/agent-protocol";

const encoder = new TextEncoder();
/**
 * Select stored history that always passes request validation. Questions that were
 * stopped or failed (a user turn without a reply) are skipped, long answers are
 * clipped, and the oldest turns are dropped until the request fits.
 */
export function requestHistory(
  messages: ChatMessage[],
  turnstileToken = "",
  a2uiAction?: unknown,
  envelope = (selected: ChatMessage[]): unknown => ({
    messages: selected,
    turnstileToken,
    a2uiAction,
  }),
): ChatMessage[] {
  let history = messages
    .filter(
      (message, index) =>
        index === messages.length - 1 ||
        message.role === "assistant" ||
        messages[index + 1]?.role === "assistant",
    )
    .slice(-CONTEXT_MESSAGES)
    .map(({ role, content }) => {
      const clipped = content.slice(0, MAX_MESSAGE_CHARS);
      return {
        role,
        content: clipped.trim() ? clipped : content.trimStart().slice(0, MAX_MESSAGE_CHARS),
      };
    });
  while (
    history.length > 1 &&
    (history[0].role !== "user" ||
      encoder.encode(JSON.stringify(envelope(history))).byteLength > MAX_BODY_BYTES)
  )
    history = history.slice(1);
  return history;
}
