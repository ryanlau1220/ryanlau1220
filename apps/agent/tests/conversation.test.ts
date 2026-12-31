import type { ChatMessage } from "@workspace/api/agent";
import { CONTEXT_MESSAGES, MAX_BODY_BYTES, MAX_MESSAGE_CHARS } from "@workspace/api/agent-protocol";
import { describe, expect, it } from "vitest";
import { requestHistory } from "../src/conversation";

const turn = (index: number): ChatMessage[] => [
  { role: "user", content: `Question ${index}` },
  { role: "assistant", content: `Answer ${index}` },
];
const bytes = (messages: ChatMessage[]) =>
  new TextEncoder().encode(JSON.stringify({ messages })).byteLength;

describe("request history", () => {
  it("sends only the recent turns the model receives, starting with a question", () => {
    const history = requestHistory([
      ...Array.from({ length: 8 }, (_, i) => turn(i)).flat(),
      { role: "user", content: "Latest" },
    ]);
    expect(history.length).toBeLessThanOrEqual(CONTEXT_MESSAGES);
    expect(history[0].role).toBe("user");
    expect(history.at(-1)).toEqual({ role: "user", content: "Latest" });
  });
  it("clips long answers that the Worker would otherwise reject", () => {
    const history = requestHistory([
      { role: "user", content: "Tell me everything" },
      { role: "assistant", content: "a".repeat(MAX_MESSAGE_CHARS + 600) },
      { role: "user", content: "And then?" },
    ]);
    expect(history.every((message) => message.content.length <= MAX_MESSAGE_CHARS)).toBe(true);
    expect(history).toHaveLength(3);
  });
  it("never clips a message down to whitespace the Worker rejects", () => {
    // Found by tests/properties.test.ts: leading blanks filled the whole clipped message.
    const history = requestHistory([
      { role: "user", content: `${" ".repeat(MAX_MESSAGE_CHARS)}question` },
    ]);
    expect(history).toEqual([{ role: "user", content: "question" }]);
    expect(requestHistory([{ role: "user", content: "    indented text" }])).toEqual([
      { role: "user", content: "    indented text" },
    ]);
  });
  it("skips questions that were stopped before an answer", () => {
    expect(
      requestHistory([
        ...turn(1),
        { role: "user", content: "Stopped question" },
        { role: "user", content: "New question" },
      ]).map((message) => message.content),
    ).toEqual(["Question 1", "Answer 1", "New question"]);
  });
  it("drops the oldest turns until multibyte text fits the request limit", () => {
    const long = "研".repeat(MAX_MESSAGE_CHARS);
    const history = requestHistory([
      { role: "user", content: long },
      { role: "assistant", content: long },
      { role: "user", content: long },
      { role: "assistant", content: long },
      { role: "user", content: "最后的问题" },
    ]);
    expect(bytes(history)).toBeLessThanOrEqual(MAX_BODY_BYTES);
    expect(history[0].role).toBe("user");
    expect(history.at(-1)?.content).toBe("最后的问题");
  });
  it("accounts for the verification token when limiting the request body", () => {
    const token = "t".repeat(2000);
    const long = "研".repeat(1600);
    const messages: ChatMessage[] = [
      { role: "user", content: long },
      { role: "assistant", content: long },
      { role: "user", content: long },
    ];
    expect(requestHistory(messages)).toHaveLength(3);
    const history = requestHistory(messages, token);
    expect(history).toEqual([messages[2]]);
    const payload = JSON.stringify({ messages: history, turnstileToken: token });
    expect(new TextEncoder().encode(payload).byteLength).toBeLessThanOrEqual(MAX_BODY_BYTES);
  });
});
