import { describe, expect, it } from "vitest";
import { generateWithPi } from "../src/agent/pi";

const model = "@cf/google/gemma-4-26b-a4b-it";
const sse = (content: string) =>
  new Response(
    `data: ${JSON.stringify({ id: "test", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] })}\n\n` +
      `data: ${JSON.stringify({ id: "test", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } },
  );

describe("non-durable Pi adapter", () => {
  it("sends bounded conversation and evidence instructions through Workers AI", async () => {
    let body: Record<string, unknown> | undefined;
    const binding = {
      run: async (_model: string, input: unknown) => {
        body = input as Record<string, unknown>;
        return sse('{"answer":"Ryan builds software.","citations":["src"]}');
      },
    };
    const answer = await generateWithPi({
      binding: binding as never,
      model,
      system: "Use approved evidence only.",
      messages: [
        { role: "user", content: "Who is Ryan?" },
        { role: "assistant", content: "A developer." },
        { role: "user", content: "What does he build?" },
      ],
    });
    expect(answer).toContain('"citations"');
    expect(body?.stream).toBe(true);
    expect(body?.max_tokens).toBe(650);
    expect(body?.chat_template_kwargs).toEqual({ enable_thinking: false });
    const sent = JSON.stringify(body?.messages);
    expect(sent).toContain("Use approved evidence only.");
    expect(sent).toContain("Who is Ryan?");
    expect(sent).toContain("A developer.");
    expect(sent).toContain("What does he build?");
    expect(body?.tools).toBeUndefined();
  });
  it("aborts the model request when the caller's signal fires", async () => {
    let seen: AbortSignal | undefined;
    let started!: () => void;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const binding = {
      run: (_model: string, _input: unknown, options?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          seen = options?.signal;
          seen?.addEventListener("abort", () => reject(new Error("aborted")));
          started();
        }),
    };
    const caller = new AbortController();
    const pending = generateWithPi({
      binding: binding as never,
      model,
      system: "test",
      messages: [{ role: "user", content: "hi" }],
      signal: caller.signal,
    });
    await running;
    caller.abort();
    await expect(pending).rejects.toThrow();
    expect(seen?.aborted).toBe(true);
  });
  it("fails closed on provider errors", async () => {
    const binding = { run: async () => new Response("unavailable", { status: 503 }) };
    await expect(
      generateWithPi({
        binding: binding as never,
        model,
        system: "test",
        messages: [{ role: "user", content: "hi" }],
      }),
    ).rejects.toThrow();
  });
});
