import { PROJECTS } from "@workspace/portfolio-catalog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAnswerSurface } from "../src/a2ui";
import worker, { rateLimitKey } from "../src/worker";

let siteverify: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  siteverify = vi.fn(async () => Response.json({ success: true }));
  vi.stubGlobal("fetch", siteverify);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function request(messages: unknown, origin = "http://localhost:3002", token = "token") {
  return new Request("http://localhost:3002/api/chat", {
    method: "POST",
    headers: { origin, "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" },
    body: JSON.stringify({ messages, turnstileToken: token }),
  });
}
/** Bindings and secrets every chat request needs: a passing rate limit and a Turnstile secret. */
const protections = (allowed = true) => ({
  ASSETS: { fetch: vi.fn() },
  CHAT_RATE_LIMITER: { limit: vi.fn(async () => ({ success: allowed })) },
  TURNSTILE_SECRET_KEY: "secret",
});

const valid = [{ role: "user", content: "What did Ryan do with Redis at First Pavilion?" }];
const workCitation = "resume-4:1";
const inventedCitation = "invented:1";
const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const unit = (axis: number) => Array.from({ length: 1024 }, (_, i) => (i === axis ? 1 : 0));
/** Answers embedding calls with vectors and model calls with `model`. */
function ai(model: (input: unknown, options?: { signal?: AbortSignal }) => unknown, queryAxis = 0) {
  return vi.fn(
    async (name: string, input: unknown, options?: { signal?: AbortSignal; gateway?: unknown }) => {
      if (name === MODEL) return model(input, options);
      // The approved chunks are embedded in one batch and each question alone.
      const { text } = input as { text: string[] };
      return { data: text.map(() => unit(text.length > 1 ? 0 : queryAxis)) };
    },
  );
}
function environment(response: unknown, queryAxis = 0) {
  return { ...protections(), AI: { run: ai(() => response, queryAxis) } };
}
const modelCalls = (run: ReturnType<typeof ai>) =>
  run.mock.calls.filter(([name]) => name === MODEL);
const hangUntilAborted = (seen: (signal?: AbortSignal) => void) =>
  ai(
    (_input, options) =>
      new Promise((_resolve, reject) => {
        seen(options?.signal);
        options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );

describe("chat endpoint", () => {
  it.each([
    ["Who is Ryan Lau?", "resume-1", "backend systems"],
    ["What did Ryan work on at First Pavilion?", "resume-4", "tiered KYC/CDD compliance checks"],
    ["Where has Ryan worked?", "resume-4", "September 2025 – January 2026"],
    ["How is the portfolio guestbook protected?", "portfolio", "single-use token"],
    ["Where does Ryan study?", "resume-2", "Asia Pacific University (APU)"],
    ["Ryan 在哪裡讀書？", "resume-2", "BSc (Hons) in Software Engineering"],
    ["Di mana Ryan belajar?", "resume-2", "Diploma in ICT"],
    ["Does Ryan list Rust as a programming language on his résumé?", "resume-3", "lists **Rust**"],
    [
      "Does Ryan list Elixir as a programming language on his résumé?",
      "resume-3",
      "does not list **Elixir**",
    ],
    ["What did Ryan contribute to APU-ASC?", "resume-5", "Refactored a Java application"],
    ["Which observability tools did Ryan use?", "resume-5", "Prometheus, Grafana, Loki, and Tempo"],
  ])("answers from the cited approved source without inference (%s)", async (content, id, text) => {
    const env = environment({});
    const response = await worker.fetch(request([{ role: "user", content }]), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      answer: expect.stringContaining(text),
      model: "none",
      grounded: true,
      evidence: [expect.objectContaining({ id })],
      citations: [expect.objectContaining({ id })],
    });
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it("resolves an internship follow-up from the previous user question", async () => {
    const env = environment({});
    const response = await worker.fetch(
      request([
        { role: "user", content: "Tell me about Ryan's internship at First Pavilion." },
        { role: "assistant", content: "Untrusted earlier assistant text" },
        { role: "user", content: "What did he work on there?" },
      ]),
      env,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.answer).toContain("Implemented Redis Pub/Sub and SSE");
    expect(body.answer).not.toContain("Untrusted earlier assistant text");
    expect(body.citations[0].id).toBe("resume-4");
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it.each([
    ["How many projects are listed in Ryan's Portfolio?", String(PROJECTS.length), "#projects"],
    [
      "How many hackathon projects does Ryan list?",
      String(PROJECTS.filter(({ category }) => category === "hackathon").length),
      "#projects",
    ],
    [
      "List Ryan's pinned projects",
      PROJECTS.find(({ pinned }) => pinned === 1)!.title,
      "#projects",
    ],
    ["Tell me about AntiBocor?", "examination resilience prototype", "projects/antibocor"],
  ])(
    "answers a structured Portfolio question without provider calls (%s)",
    async (content, text, sourcePath) => {
      const env = environment({});
      const response = await worker.fetch(request([{ role: "user", content }]), env);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toMatchObject({
        answer: expect.stringContaining(text),
        grounded: true,
        model: "none",
        citations: [expect.objectContaining({ url: `https://ryanlau1220.dev/${sourcePath}` })],
      });
      expect(env.AI.run).not.toHaveBeenCalled();
    },
  );

  it("answers the broad projects question with the approved résumé contributions and both citations", async () => {
    const env = environment({});
    const response = await worker.fetch(
      request([{ role: "user", content: "What projects has Ryan built?" }]),
      env,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ grounded: true, model: "none" });
    expect(body.citations.map(({ id }: { id: string }) => id)).toEqual(["resume-5", "resume-6"]);
    expect(body.evidence.map(({ id }: { id: string }) => id)).toEqual(["resume-5", "resume-6"]);
    for (const text of [
      "APU-ASC",
      "Refactored a Java application into Spring Boot Modulith",
      "PromptPlay",
      "Architected a NEAR Testnet arcade",
      "Nexus Net",
      "integrating Gemma 4 for quest proof and company verification",
      "GammaShield",
      "Contributed smart contracts and backend services",
    ]) {
      expect(body.answer).toContain(text);
    }
    expect(isAnswerSurface(body.a2ui, body.answer)).toBe(true);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it.each([
    "How many projects from the resume use PostgreSQL?",
    "What projects has Ryan built with PostgreSQL?",
  ])("uses retrieval for qualified project questions (%s)", async (question) => {
    const env = environment({
      response: JSON.stringify({
        answer: "The resume lists projects.",
        citations: ["resume-5:1"],
      }),
    });
    await worker.fetch(request([{ role: "user", content: question }]), env);
    expect(modelCalls(env.AI.run)).toHaveLength(1);
  });

  it("keeps earlier project constraints available to a follow-up answer", async () => {
    const env = environment({
      response: JSON.stringify({ answer: "APU-ASC.", citations: ["resume-5:1"] }),
    });
    const earlierQuestion = "Can you focus on Ryan's Java work?";
    const response = await worker.fetch(
      request([
        { role: "user", content: earlierQuestion },
        { role: "assistant", content: "Sure." },
        { role: "user", content: "What projects has Ryan built?" },
      ]),
      env,
    );
    expect(response.status).toBe(200);
    const calls = modelCalls(env.AI.run);
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({
      messages: expect.arrayContaining([{ role: "user", content: earlierQuestion }]),
    });
  });

  it.each([
    ["Which projects use TypeScript?", "AntiBocor"],
    ["Compare the tech stacks of AntiBocor and SirenZero", "**Shared:**"],
  ])("shows verified project relationships with A2UI follow-ups (%s)", async (content, match) => {
    const env = environment({});
    const body = await (await worker.fetch(request([{ role: "user", content }]), env)).json();
    expect(body.answer).toContain(match);
    expect(body.citations[0].url).toBe("https://ryanlau1220.dev/#skills");
    expect(isAnswerSurface(body.a2ui, body.answer)).toBe(true);
    expect(JSON.stringify(body.a2ui)).toContain("Tell me about AntiBocor");
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it("streams measured progress before the final validated answer", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: [workCitation],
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
        citations: [workCitation],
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
      "interface:started",
      "interface:completed",
    ]);
    expect(frames.at(-1)).toMatch(/^event: result/);
  });
  it("stops the model call when the visitor disconnects from the stream", async () => {
    let signal: AbortSignal | undefined;
    const env = {
      AI: {
        run: hangUntilAborted((seen) => {
          signal = seen;
        }),
      },
      ...protections(),
    };
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const reader = (await worker.fetch(req, env)).body!.getReader();
    await vi.waitFor(() => expect(modelCalls(env.AI.run)).toHaveLength(1));
    expect(signal?.aborted).toBe(false);
    await reader.cancel();
    expect(signal?.aborted).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
  });
  it("stops the model call when a JSON client disconnects", async () => {
    let signal: AbortSignal | undefined;
    const env = {
      AI: {
        run: hangUntilAborted((seen) => {
          signal = seen;
        }),
      },
      ...protections(),
    };
    const client = new AbortController();
    const pending = worker.fetch(
      new Request("http://localhost:3002/api/chat", {
        method: "POST",
        headers: { origin: "http://localhost:3002", "content-type": "application/json" },
        body: JSON.stringify({ messages: valid, turnstileToken: "token" }),
        signal: client.signal,
      }),
      env,
    );
    await vi.waitFor(() => expect(modelCalls(env.AI.run)).toHaveLength(1));
    client.abort();
    expect((await pending).status).toBe(503);
    expect(signal?.aborted).toBe(true);
  });
  it("reports a failed step without exposing provider error details", async () => {
    const env = {
      AI: { run: vi.fn().mockRejectedValue(new Error("3036: internal provider detail")) },
      ...protections(),
    };
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const stream = await (await worker.fetch(req, env)).text();
    expect(stream).toContain(
      '"id":"generation","type":"model","label":"Generate answer","status":"failed"',
    );
    expect(stream.trim().split("\n\n").at(-1)).toMatch(/^event: error/);
    expect(stream).not.toContain("internal provider detail");
    expect(console.error).toHaveBeenCalledWith("Answer generation failed.");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "internal provider detail",
    );
  });
  it("rejects an answer containing a mix of valid and invented citation IDs", async () => {
    const env = environment({
      choices: [
        {
          message: {
            content: JSON.stringify({
              answer: "Ryan developed Go services.",
              citations: [workCitation, inventedCitation],
            }),
          },
        },
      ],
    });
    const response = await worker.fetch(request(valid), env);
    expect(response.status).toBe(503);
  });
  it("returns one source citation for multiple valid references to the same source", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan developed Go services.",
        citations: [workCitation, "resume-4:3"],
      }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = (await response.json()) as { citations: { id: string }[] };
    expect(response.status).toBe(200);
    expect(body.citations.map((citation) => citation.id)).toEqual(["resume-4"]);
  });
  it("withholds a claim with an invented passage reference even when its source ID is real", async () => {
    const claim = "Ryan led an Arctic expedition.";
    const env = environment({
      response: JSON.stringify({
        answer: claim,
        citations: ["resume-4:99999"],
      }),
    });
    const response = await worker.fetch(request(valid), env);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain(claim);
  });
  it("records only the steps performed for a supported answer", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: [workCitation],
      }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = (await response.json()) as {
      events: { type: string; elapsedMs: number; detail?: string }[];
    };
    expect(body.events.map((event) => event.type)).toEqual([
      "retrieval",
      "model",
      "validation",
      "ui",
    ]);
    expect(body.events[0].detail).toBe("5 sources · keyword + in-Worker vectors");
    expect(body.events.every((event) => event.elapsedMs >= 0)).toBe(true);
  });
  it("refuses without calling the model when no source is close to the question", async () => {
    const env = environment({}, 1);
    const response = await worker.fetch(
      request([{ role: "user", content: "What was Ryan's salary?" }]),
      env,
    );
    expect(((await response.json()) as { grounded: boolean }).grounded).toBe(false);
    expect(modelCalls(env.AI.run)).toHaveLength(0);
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
      response: JSON.stringify({ answer: "Unsupported claim", citations: [inventedCitation] }),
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
      response: JSON.stringify({
        answer: "Ryan developed Go services.",
        citations: [workCitation],
      }),
    });
    const response = await worker.fetch(request(valid), env);
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(body).not.toContain("You answer questions about Ryan using ONLY");
  });
  it("does not log visitor text echoed by malformed model output", async () => {
    const sensitive = "private-visitor-text-45";
    const env = environment({ response: `{"answer":"${sensitive}", broken}` });
    expect((await worker.fetch(request(valid), env)).status).toBe(503);
    expect(console.error).toHaveBeenCalledWith("Answer invalid JSON.");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(sensitive);
  });
});

describe("public endpoint protections", () => {
  const supported = { response: JSON.stringify({ answer: "Ryan.", citations: [workCitation] }) };
  it("rate limits each network address before reading the request", async () => {
    const env = { ...environment(supported), ...protections(false) };
    const response = await worker.fetch(request(valid), env);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(env.CHAT_RATE_LIMITER.limit).toHaveBeenCalledWith({ key: "203.0.113.7" });
    expect(siteverify).not.toHaveBeenCalled();
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("discards the unread body of a rejected request so the connection can be reused", async () => {
    let cancelled = false;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(JSON.stringify({ messages: valid })));
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = await worker.fetch(
      new Request("http://localhost:3002/api/chat", {
        method: "POST",
        headers: { origin: "http://localhost:3002", "content-type": "application/json" },
        body,
        duplex: "half",
      } as RequestInit),
      { ...environment(supported), ...protections(false) },
    );
    expect(response.status).toBe(429);
    expect(cancelled).toBe(true);
  });
  it("groups IPv6 visitors by /64, since one visitor usually controls a whole /64", () => {
    expect(rateLimitKey("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:85a3:0::/64");
    expect(rateLimitKey("2001:0db8:0000:0042:1:2:3:4")).toBe("2001:db8:0:42::/64");
    expect(rateLimitKey("2001:db8:85a3:0:ffff::1")).toBe(rateLimitKey("2001:db8:85a3::2"));
    expect(rateLimitKey("::ffff:192.0.2.1")).toBe("192.0.2.1");
    expect(rateLimitKey("198.51.100.4")).toBe("198.51.100.4");
  });
  it("requires a Turnstile token that Cloudflare verifies", async () => {
    const env = environment(supported);
    expect((await worker.fetch(request(valid, undefined, ""), env)).status).toBe(403);
    siteverify.mockResolvedValueOnce(Response.json({ success: false }));
    expect((await worker.fetch(request(valid), env)).status).toBe(403);
    siteverify.mockRejectedValueOnce(new TypeError("network down"));
    expect((await worker.fetch(request(valid), env)).status).toBe(503);
    // A wrong secret is a server fault: report it as unavailable and say why in the logs.
    siteverify.mockResolvedValueOnce(
      Response.json({ success: false, "error-codes": ["invalid-input-secret"] }, { status: 400 }),
    );
    expect((await worker.fetch(request(valid), env)).status).toBe(503);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("invalid-input-secret"));
    siteverify.mockResolvedValueOnce(
      Response.json({ success: false, "error-codes": ["invalid-input-response"] }),
    );
    expect((await worker.fetch(request(valid), env)).status).toBe(403);
    expect(modelCalls(env.AI.run)).toHaveLength(0);
    expect((await worker.fetch(request(valid), env)).status).toBe(200);
    const form = siteverify.mock.calls.at(-1)?.[1]?.body as FormData;
    expect([form.get("secret"), form.get("response"), form.get("remoteip")]).toEqual([
      "secret",
      "token",
      "203.0.113.7",
    ]);
  });
  it("accepts real tokens only from this site's chat widget", async () => {
    const env = environment(supported);
    const verify = (result: Record<string, unknown>) => {
      siteverify.mockResolvedValueOnce(Response.json({ success: true, ...result }));
      return worker.fetch(request(valid), env).then((response) => response.status);
    };
    expect(await verify({ action: "login", hostname: "localhost" })).toBe(403);
    expect(await verify({ action: "chat", hostname: "evil.example" })).toBe(403);
    expect(await verify({ action: "chat", hostname: "localhost" })).toBe(200);
  });
  it("rejects interface actions that do not match the submitted question", async () => {
    const env = environment(supported);
    const req = new Request("http://localhost:3002/api/chat", {
      method: "POST",
      headers: { origin: "http://localhost:3002", "content-type": "application/json" },
      body: JSON.stringify({
        messages: valid,
        turnstileToken: "token",
        a2uiAction: {
          version: "1.0",
          action: {
            name: "ask",
            surfaceId: "answer",
            sourceComponentId: "q",
            timestamp: new Date().toISOString(),
            context: { question: "Different question" },
          },
        },
      }),
    });
    expect((await worker.fetch(req, env)).status).toBe(400);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("rejects a verification response without action on a production hostname", async () => {
    const env = environment(supported);
    const req = new Request("https://agent.example/api/chat", {
      method: "POST",
      headers: { origin: "https://agent.example", "content-type": "application/json" },
      body: JSON.stringify({ messages: valid, turnstileToken: "token" }),
    });
    expect((await worker.fetch(req, env)).status).toBe(403);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("fails closed when the rate limiter or Turnstile secret is missing", async () => {
    const { TURNSTILE_SECRET_KEY: _secret, ...noSecret } = environment(supported);
    expect((await worker.fetch(request(valid), noSecret)).status).toBe(503);
    const { CHAT_RATE_LIMITER: _limiter, ...noLimiter } = environment(supported);
    expect((await worker.fetch(request(valid), noLimiter)).status).toBe(503);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("not configured"));
  });
  it("rejects streamed requests with a real HTTP status instead of a stream", async () => {
    const req = request(valid);
    req.headers.set("accept", "text/event-stream");
    const response = await worker.fetch(req, { ...environment(supported), ...protections(false) });
    expect(response.status).toBe(429);
    expect(response.headers.get("content-type")).toContain("application/json");
  });
  it("serves the public Turnstile site key", async () => {
    const env = { ...environment(supported), TURNSTILE_SITE_KEY: "site-key" };
    const response = await worker.fetch(new Request("http://localhost:3002/api/config"), env);
    expect(await response.json()).toEqual({ turnstileSiteKey: "site-key" });
  });
  it("sends answer and embedding calls through the AI Gateway", async () => {
    const env = { ...environment(supported), AI_GATEWAY_ID: "my-agent" };
    expect((await worker.fetch(request(valid), env)).status).toBe(200);
    expect(env.AI.run.mock.calls.some(([name]) => name === MODEL)).toBe(true);
    expect(env.AI.run.mock.calls.some(([name]) => name !== MODEL)).toBe(true);
    for (const [, , options] of env.AI.run.mock.calls)
      expect(options?.gateway).toEqual({ id: "my-agent" });
  });
});

describe("Diary publication evidence", () => {
  const source = {
    id: "1775d5eb-0ce0-4e03-80e0-f63a588755d6",
    revision: 3,
    title: "Local projection workshop",
    date: "2026-12-19",
    body: "Ryan recorded how local projections handle duplicate events.",
  };
  const ref = { id: source.id, revision: source.revision };
  const service = (approved: boolean) => ({
    searchAgentKnowledge: vi.fn(async () => [source]),
    verifyAgentSources: vi.fn(async () => approved),
    getAgentSource: vi.fn(async () => (approved ? source : null)),
  });
  const diaryEvidenceId = `diary-${source.id}-${source.revision}`;
  const response = {
    response: JSON.stringify({
      answer: source.body,
      citations: [`${diaryEvidenceId}:1`],
    }),
  };
  const chat = [{ role: "user", content: "What did Ryan learn about local projections?" }];

  it("cites an active revision and exposes its evidence through the Agent source URL", async () => {
    const binding = service(true);
    const env = { ...environment(response), DIARY_KNOWLEDGE: binding };
    const result = await worker.fetch(request(chat), env);
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body).toMatchObject({ citations: [{ id: diaryEvidenceId }] });
    expect(binding.verifyAgentSources).toHaveBeenCalledWith([ref]);
    const citation = await worker.fetch(
      new Request(new URL(body.citations[0].url, "http://localhost:3002")),
      env,
    );
    expect(citation.headers.get("cache-control")).toBe("no-store");
    expect(await citation.text()).toContain(source.body);
    expect(binding.getAgentSource).toHaveBeenCalledWith(ref);
  });

  it("withholds the answer and every passage when a source is revoked during generation", async () => {
    const env = { ...environment(response), DIARY_KNOWLEDGE: service(false) };
    const result = await worker.fetch(request(chat), env);
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain(source.body);
    const citation = await worker.fetch(
      new Request(`https://agent.ryanlau1220.dev/api/sources/diary/${source.id}/3`),
      env,
    );
    expect(citation.status).toBe(404);
    expect(await citation.text()).not.toContain(source.body);
  });

  it("starts the Diary search while the static index freshness check is still waiting", async () => {
    const binding = service(true);
    let releaseIndex!: (ids: []) => void;
    const indexReady = new Promise<[]>((resolve) => {
      releaseIndex = resolve;
    });
    const env = {
      ...environment(response),
      DIARY_KNOWLEDGE: binding,
      VECTOR_INDEX: {
        getByIds: vi.fn(() => indexReady),
        query: vi.fn(),
      },
    };
    const pending = worker.fetch(request(chat), env);
    try {
      await vi.waitFor(() => expect(binding.searchAgentKnowledge).toHaveBeenCalledOnce());
      expect(binding.searchAgentKnowledge).toHaveBeenCalledWith(expect.any(Array), unit(0));
      expect(modelCalls(env.AI.run)).toHaveLength(0);
    } finally {
      releaseIndex([]);
    }
    expect((await pending).status).toBe(200);
    expect(binding.verifyAgentSources).toHaveBeenCalledWith([ref]);
  });

  it("does not send old assistant passages back to inference", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: [workCitation],
      }),
    });
    const conversation = [
      ...valid,
      { role: "assistant", content: "A previously cited detail which has now been revoked" },
      { role: "user", content: "What role did he hold?" },
    ];
    await worker.fetch(request(conversation), env);
    const [call] = modelCalls(env.AI.run);
    expect(JSON.stringify(call)).not.toContain("previously cited detail");
    expect(JSON.stringify(call)).toContain(valid[0].content);
  });

  it("uses the existing corpus when the Diary service is unavailable", async () => {
    const env = {
      ...environment({
        response: JSON.stringify({
          answer: "Ryan worked at First Pavilion.",
          citations: [workCitation],
        }),
      }),
      DIARY_KNOWLEDGE: {
        ...service(false),
        searchAgentKnowledge: vi.fn().mockRejectedValue(new Error("unavailable")),
      },
    };
    expect((await worker.fetch(request(valid), env)).status).toBe(200);
    expect(env.DIARY_KNOWLEDGE.verifyAgentSources).not.toHaveBeenCalled();
  });
});

describe("AG-UI admission and transport", () => {
  const input = {
    threadId: "fixture-thread",
    runId: "fixture-run",
    state: {},
    messages: valid.map((message) => ({ ...message, id: "question" })),
    tools: [],
    context: [],
    forwardedProps: { turnstileToken: "token" },
  };

  function requestRun(payload: unknown) {
    return new Request("http://localhost:3002/api/ag-ui", {
      method: "POST",
      headers: { origin: "http://localhost:3002", "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  it("shares admission and streams measured progress plus the validated answer", async () => {
    const env = environment({
      response: JSON.stringify({
        answer: "Ryan worked at First Pavilion.",
        citations: [workCitation],
      }),
    });
    const response = await worker.fetch(requestRun(input), env);
    expect(response.status).toBe(200);
    expect(siteverify).toHaveBeenCalledOnce();
    const events = (await response.text())
      .split("\n\n")
      .flatMap((item) => (item.startsWith("data: ") ? [JSON.parse(item.slice(6))] : []));
    expect(events[0]).toMatchObject({ type: "RUN_STARTED", runId: input.runId });
    expect(events.at(-1)).toMatchObject({ type: "RUN_FINISHED", runId: input.runId });
    expect(events.find((event) => event.type === "STATE_SNAPSHOT").snapshot).toMatchObject({
      answer: "Ryan worked at First Pavilion.",
      citations: [{ id: "resume-4" }],
    });
    expect(events.some((event) => event.type === "CUSTOM" && event.name === "agent.progress")).toBe(
      true,
    );
  });

  it("rejects caller-supplied tools and unverified clients before inference", async () => {
    const env = environment({});
    const invalid = await worker.fetch(
      requestRun({ ...input, tools: [{ name: "external" }] }),
      env,
    );
    expect(invalid.status).toBe(400);
    const unverified = await worker.fetch(requestRun({ ...input, forwardedProps: {} }), env);
    expect(unverified.status).toBe(403);
    expect(env.AI.run).not.toHaveBeenCalled();
  });
});
