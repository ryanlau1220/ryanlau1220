import { describe, expect, it } from "vitest";
import { readChatResponse } from "../src/chat-stream";

describe("chat response stream", () => {
  it("handles split progress frames and returns the completed answer", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'event: status\r\ndata: {"id":"r","type":"retrieval",',
      '"label":"Retrieved","status":"completed"}\r\n\r\nevent: result\ndata: {"answer":"Safe"}\n\n',
    ];
    const stream = new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => {
          controller.enqueue(encoder.encode(chunk));
        });
        controller.close();
      },
    });
    const events: string[] = [];
    expect(
      await readChatResponse<{ answer: string }>(
        new Response(stream, { headers: { "content-type": "text/event-stream" } }),
        (event) => events.push(event.label),
      ),
    ).toEqual({ answer: "Safe" });
    expect(events).toEqual(["Retrieved"]);
  });
  it("rejects a truncated stream and propagates errors", async () => {
    await expect(
      readChatResponse(
        new Response("event: status\ndata: {}\n\n", {
          headers: { "content-type": "text/event-stream" },
        }),
        () => {},
      ),
    ).rejects.toThrow("before an answer");
    await expect(
      readChatResponse(
        new Response('event: error\ndata: {"error":"Unavailable"}\n\n', {
          headers: { "content-type": "text/event-stream" },
        }),
        () => {},
      ),
    ).rejects.toThrow("Unavailable");
  });
  it("accepts legacy JSON responses", async () => {
    expect(await readChatResponse(Response.json({ answer: "Legacy" }), () => {})).toEqual({
      answer: "Legacy",
    });
  });
});
