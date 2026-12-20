import { describe, expect, it } from "vitest";
import { isAnswer, readChatResponse, type StreamStatus } from "../src/chat-stream";

const sse = (body: string) =>
  new Response(body, { headers: { "content-type": "text/event-stream" } });
const hasAnswer = (data: unknown): data is { answer: string } =>
  !!data && typeof data === "object" && typeof (data as { answer?: unknown }).answer === "string";
const answer = {
  answer: "Ryan worked at First Pavilion.",
  citations: [{ id: "resume-4", title: "Resume", section: "WORK", url: "https://example.com" }],
  evidence: [
    {
      id: "resume-4",
      title: "Resume",
      section: "WORK",
      url: "https://example.com",
      content: "x",
      hash: "h",
    },
  ],
  model: "model",
  elapsedMs: 10,
  grounded: true,
  events: [{ id: "retrieval", type: "retrieval", label: "Retrieve", status: "completed" }],
};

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
      await readChatResponse(
        new Response(stream, { headers: { "content-type": "text/event-stream" } }),
        (event) => events.push(event.label),
        hasAnswer,
      ),
    ).toEqual({ answer: "Safe" });
    expect(events).toEqual(["Retrieved"]);
  });
  it("reports steps that have started as well as finished", async () => {
    const statuses: StreamStatus["status"][] = [];
    await readChatResponse(
      sse(
        'event: status\ndata: {"id":"g","type":"model","label":"Generate","status":"started"}\n\n' +
          'event: status\ndata: {"id":"g","type":"model","label":"Generate","status":"completed","elapsedMs":5}\n\n' +
          'event: result\ndata: {"answer":"Done"}\n\n',
      ),
      (event) => statuses.push(event.status),
      hasAnswer,
    );
    expect(statuses).toEqual(["started", "completed"]);
  });
  it("waits for the matching AG-UI finish before accepting a validated snapshot", async () => {
    const frame = (data: object) => `data: ${JSON.stringify(data)}\n\n`;
    const ids = { threadId: "thread", runId: "run" };
    const frames =
      frame({ type: "RUN_STARTED", ...ids }) +
      frame({ type: "STATE_SNAPSHOT", snapshot: { answer: "Safe" } });
    await expect(readChatResponse(sse(frames), () => {}, hasAnswer)).rejects.toThrow(
      "before an answer",
    );
    await expect(
      readChatResponse(
        sse(frames + frame({ type: "RUN_FINISHED", ...ids, runId: "wrong" })),
        () => {},
        hasAnswer,
      ),
    ).rejects.toThrow("incomplete answer");
    await expect(
      readChatResponse(sse(frames + frame({ type: "RUN_FINISHED", ...ids })), () => {}, hasAnswer),
    ).resolves.toEqual({ answer: "Safe" });
  });
  it("rejects a truncated stream and propagates errors", async () => {
    await expect(
      readChatResponse(sse("event: status\ndata: {}\n\n"), () => {}, hasAnswer),
    ).rejects.toThrow("before an answer");
    await expect(
      readChatResponse(sse('event: error\ndata: {"error":"Unavailable"}\n\n'), () => {}, hasAnswer),
    ).rejects.toThrow("Unavailable");
  });
  it("replaces parser errors with a readable message", async () => {
    await expect(
      readChatResponse(sse("event: result\ndata: {not json\n\n"), () => {}, hasAnswer),
    ).rejects.toThrow("malformed response");
    await expect(
      readChatResponse(
        new Response("<!doctype html><title>Bad gateway</title>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
        () => {},
        hasAnswer,
      ),
    ).rejects.toThrow("unavailable (HTTP 502)");
  });
  it("rejects results the interface cannot render", async () => {
    await expect(
      readChatResponse(sse('event: result\ndata: {"unexpected":true}\n\n'), () => {}, isAnswer),
    ).rejects.toThrow("incomplete answer");
    await expect(
      readChatResponse(
        sse(
          `event: result\ndata: ${JSON.stringify({ ...answer, citations: [{ ...answer.citations[0], url: "javascript:alert(1)" }] })}\n\n`,
        ),
        () => {},
        isAnswer,
      ),
    ).rejects.toThrow("incomplete answer");
    expect(
      await readChatResponse(
        sse(`event: result\ndata: ${JSON.stringify(answer)}\n\n`),
        () => {},
        isAnswer,
      ),
    ).toEqual(answer);
  });
  it("cancels the response stream when it gives up", async () => {
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("event: result\ndata: {bad\n\n"));
      },
      cancel() {
        cancelled = true;
      },
    });
    await expect(
      readChatResponse(
        new Response(stream, { headers: { "content-type": "text/event-stream" } }),
        () => {},
        hasAnswer,
      ),
    ).rejects.toThrow();
    expect(cancelled).toBe(true);
  });
  it("accepts legacy JSON responses", async () => {
    expect(
      await readChatResponse(Response.json({ answer: "Legacy" }), () => {}, hasAnswer),
    ).toEqual({
      answer: "Legacy",
    });
  });
});
