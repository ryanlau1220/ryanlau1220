/** Request limits shared by the browser client and the Worker's validation. */
export const MAX_MESSAGES = 10;
export const MAX_MESSAGE_CHARS = 2000;
export const MAX_BODY_BYTES = 16000;
/** The model receives at most this many recent messages, so the client sends no more. */
export const CONTEXT_MESSAGES = 6;

export type ChatMessage = { role: "user" | "assistant"; content: string };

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
    .map(({ role, content }) => ({ role, content: content.slice(0, MAX_MESSAGE_CHARS) }));
  while (
    history.length > 1 &&
    (history[0].role !== "user" ||
      encoder.encode(JSON.stringify(envelope(history))).byteLength > MAX_BODY_BYTES)
  )
    history = history.slice(1);
  return history;
}
