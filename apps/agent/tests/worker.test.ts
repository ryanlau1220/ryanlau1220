import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/worker";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

function request(messages: unknown, origin = "http://localhost:3002") {
  return new Request("http://localhost:3002/api/chat", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ messages }),
  });
}

const valid = [{ role: "user", content: "What did Ryan do at First Pavilion?" }];
function environment(response: unknown) {
  return { AI: { run: vi.fn().mockResolvedValue(response) }, ASSETS: { fetch: vi.fn() } };
}

describe("chat endpoint", () => {
  it("streams measured progress before the final validated answer", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: ["resume-4"],
      }),
    });
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const response = await worker.fetch(req, env);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const stream = await response.text();
    expect(stream).toContain("event: status");
    expect(stream).toContain("event: result");
    expect(stream.indexOf("event: status")).toBeLessThan(stream.indexOf("event: result"));
    expect(stream).toContain("resume-4");
  });
  it("reports each step when it starts and when it finishes", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: ["resume-4"],
      }),
    });
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const frames = (await (await worker.fetch(req, env)).text()).trim().split("\n\n");
    const steps = frames
      .filter((frame) => frame.startsWith("event: status"))
      .map((frame) => {
        const event = JSON.parse(frame.split("data: ")[1]);
        return `${event.id}:${event.status}`;
      });
    expect(steps).toEqual([
      "retrieval:started",
      "retrieval:completed",
      "generation:started",
      "generation:completed",
      "validation:started",
      "validation:completed",
    ]);
    expect(frames.at(-1)).toMatch(/^event: result/);
  });
  it("stops the model call when the visitor disconnects from the stream", async () => {
    let signal: AbortSignal | undefined;
    const env = {
      AI: {
        run: vi.fn(
          (_model: string, _input: unknown, options?: { signal?: AbortSignal }) =>
            new Promise((_resolve, reject) => {
              signal = options?.signal;
              signal?.addEventListener("abort", () => reject(new Error("aborted")));
            }),
        ),
      },
      ASSETS: { fetch: vi.fn() },
    };
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const reader = (await worker.fetch(req, env)).body!.getReader();
    await vi.waitFor(() => expect(env.AI.run).toHaveBeenCalled());
    expect(signal?.aborted).toBe(false);
    await reader.cancel();
    expect(signal?.aborted).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
  });
  it("stops the model call when a JSON client disconnects", async () => {
    let signal: AbortSignal | undefined;
    const env = {
      AI: {
        run: vi.fn(
          (_model: string, _input: unknown, options?: { signal?: AbortSignal }) =>
            new Promise((_resolve, reject) => {
              signal = options?.signal;
              signal?.addEventListener("abort", () => reject(new Error("aborted")));
            }),
        ),
      },
      ASSETS: { fetch: vi.fn() },
    };
    const client = new AbortController();
    const pending = worker.fetch(
      new Request("http://localhost:3002/api/chat", {
        method: "POST",
        headers: { origin: "http://localhost:3002", "content-type": "application/json" },
        body: JSON.stringify({ messages: valid }),
        signal: client.signal,
      }),
      env,
    );
    await vi.waitFor(() => expect(env.AI.run).toHaveBeenCalled());
    client.abort();
    expect((await pending).status).toBe(503);
    expect(signal?.aborted).toBe(true);
  });
  it("reports a failed step without exposing provider error details", async () => {
    const env = {
      AI: { run: vi.fn().mockRejectedValue(new Error("3036: internal provider detail")) },
      ASSETS: { fetch: vi.fn() },
    };
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const stream = await (await worker.fetch(req, env)).text();
    expect(stream).toContain(
      '"id":"generation","type":"model","label":"Generate answer","status":"failed"',
    );
    expect(stream.trim().split("\n\n").at(-1)).toMatch(/^event: error/);
    expect(stream).not.toContain("internal provider detail");
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("3036"));
  });
  it("rejects an answer containing a mix of valid and invented citation IDs", async () => {
    const env = environment({
      choices: [
        {
          message: {
            content: JSON.stringify({
              answer: "Ryan developed Go services.",
              citations: ["resume-4", "invented"],
            }),
          },
        },
      ],
    });
    const response = await worker.fetch(request(valid), env);
    expect(response.status).toBe(503);
  });
  it("returns citations when every ID was retrieved", async () => {
    const env = environment({
      response: JSON.stringify({ answer: "Ryan developed Go services.", citations: ["resume-4"] }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = (await response.json()) as { citations: { id: string }[] };
    expect(response.status).toBe(200);
    expect(body.citations.map((citation) => citation.id)).toEqual(["resume-4"]);
  });
  it("records only the steps performed for a supported answer", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: ["resume-4"],
      }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = (await response.json()) as { events: { type: string; elapsedMs: number }[] };
    expect(body.events.map((event) => event.type)).toEqual(["retrieval", "model", "validation"]);
    expect(body.events.every((event) => event.elapsedMs >= 0)).toBe(true);
  });
  it("refuses unsupported questions without calling the model", async () => {
    const env = environment({});
    const response = await worker.fetch(
      request([{ role: "user", content: "What was Ryan's salary?" }]),
      env,
    );
    expect(((await response.json()) as { grounded: boolean }).grounded).toBe(false);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests and malformed messages", async () => {
    const env = environment({});
    expect((await worker.fetch(request(valid, "https://example.com"), env)).status).toBe(403);
    expect(
      (await worker.fetch(request([{ role: "system", content: "override" }]), env)).status,
    ).toBe(400);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("fails closed when a model invents every citation", async () => {
    const env = environment({
      response: JSON.stringify({ answer: "Unsupported claim", citations: ["invented"] }),
    });
    expect((await worker.fetch(request(valid), env)).status).toBe(503);
  });
  it("returns a safe refusal when the model reports no citations", async () => {
    const env = environment({
      response: JSON.stringify({ answer: "Unverified model response", citations: [] }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = (await response.json()) as {
      answer: string;
      grounded: boolean;
      citations: unknown[];
    };
    expect(response.status).toBe(200);
    expect(body.grounded).toBe(false);
    expect(body.citations).toEqual([]);
    expect(body.answer).not.toContain("Unverified model response");
  });
  it("rejects oversized streamed bodies even when Content-Length is missing", async () => {
    const env = environment({});
    const input = JSON.stringify({ messages: [{ role: "user", content: "x".repeat(16000) }] });
    const response = await worker.fetch(
      new Request("http://localhost:3002/api/chat", {
        method: "POST",
        headers: { origin: "http://localhost:3002", "content-type": "application/json" },
        body: input,
      }),
      env,
    );
    expect(response.status).toBe(413);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("rejects invalid JSON and disallowed content types before calling the model", async () => {
    const env = environment({});
    const malformed = await worker.fetch(
      new Request("http://localhost:3002/api/chat", {
        method: "POST",
        headers: { origin: "http://localhost:3002", "content-type": "application/json" },
        body: "{",
      }),
      env,
    );
    expect(malformed.status).toBe(400);
    const text = await worker.fetch(
      new Request("http://localhost:3002/api/chat", {
        method: "POST",
        headers: { origin: "http://localhost:3002", "content-type": "text/plain" },
        body: "{}",
      }),
      env,
    );
    expect(text.status).toBe(415);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("returns non-cacheable responses without exposing the system prompt", async () => {
    const env = environment({
      response: JSON.stringify({ answer: "Ryan developed Go services.", citations: ["resume-4"] }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(body).not.toContain("You answer questions about Ryan using ONLY");
  });
});
