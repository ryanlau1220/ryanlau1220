import { describe, expect, it } from "vitest";
import { createAnswerSurface } from "../src/a2ui";
import { type Answer, readChatResponse, type StreamStatus } from "../src/chat-stream";

const sse = (body: string) =>
  new Response(body, { headers: { "content-type": "text/event-stream" } });
const answer: Answer = {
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
const result = `event: result\ndata: ${JSON.stringify(answer)}\n\n`;

describe("chat response stream", () => {
  it("handles split progress frames and returns the completed answer", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'event: status\r\ndata: {"id":"r","type":"retrieval",',
      '"label":"Retrieved","status":"completed"}\r\n\r\n' + result,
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
      ),
    ).toEqual(answer);
    expect(events).toEqual(["Retrieved"]);
  });
  it("reports steps that have started as well as finished", async () => {
    const statuses: StreamStatus["status"][] = [];
    await readChatResponse(
      sse(
        'event: status\ndata: {"id":"g","type":"model","label":"Generate","status":"started"}\n\n' +
          'event: status\ndata: {"id":"g","type":"model","label":"Generate","status":"completed","elapsedMs":5}\n\n' +
          result,
      ),
      (event) => statuses.push(event.status),
    );
    expect(statuses).toEqual(["started", "completed"]);
  });
  it("waits for the matching AG-UI finish before accepting a validated snapshot", async () => {
    const frame = (data: object) => `data: ${JSON.stringify(data)}\n\n`;
    const ids = { threadId: "thread", runId: "run" };
    const snapshot = { ...answer, a2ui: createAnswerSurface(answer.answer, []) };
    const frames =
      frame({ type: "RUN_STARTED", ...ids }) + frame({ type: "STATE_SNAPSHOT", snapshot });
    await expect(readChatResponse(sse(frames), () => {})).rejects.toThrow("before an answer");
    await expect(
      readChatResponse(
        sse(frames + frame({ type: "RUN_FINISHED", ...ids, runId: "wrong" })),
        () => {},
      ),
    ).rejects.toThrow("incomplete answer");
    await expect(
      readChatResponse(sse(frames + frame({ type: "RUN_FINISHED", ...ids })), () => {}),
    ).resolves.toEqual(snapshot);
  });
  it("rejects a truncated stream and propagates errors", async () => {
    await expect(readChatResponse(sse("event: status\ndata: {}\n\n"), () => {})).rejects.toThrow(
      "before an answer",
    );
    await expect(
      readChatResponse(sse('event: error\ndata: {"error":"Unavailable"}\n\n'), () => {}),
    ).rejects.toThrow("Unavailable");
  });
  it("replaces parser errors with a readable message", async () => {
    await expect(
      readChatResponse(sse("event: result\ndata: {not json\n\n"), () => {}),
    ).rejects.toThrow("malformed response");
    await expect(
      readChatResponse(
        new Response("<!doctype html><title>Bad gateway</title>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
        () => {},
      ),
    ).rejects.toThrow("unavailable (HTTP 502)");
  });
  it("rejects results the interface cannot render", async () => {
    await expect(
      readChatResponse(sse('event: result\ndata: {"unexpected":true}\n\n'), () => {}),
    ).rejects.toThrow("incomplete answer");
    await expect(
      readChatResponse(
        sse(
          `event: result\ndata: ${JSON.stringify({ ...answer, citations: [{ ...answer.citations[0], url: "javascript:alert(1)" }] })}\n\n`,
        ),
        () => {},
      ),
    ).rejects.toThrow("incomplete answer");
    await expect(readChatResponse(sse(result), () => {})).resolves.toEqual(answer);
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
      ),
    ).rejects.toThrow();
    expect(cancelled).toBe(true);
  });
  it("accepts legacy JSON responses", async () => {
    const { events, ...legacy } = answer;
    await expect(readChatResponse(Response.json(legacy), () => {})).resolves.toEqual(legacy);
  });
});
