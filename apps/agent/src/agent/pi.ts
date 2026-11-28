import { Agent, type AgentMessage } from "@earendil-works/pi-agent-core";
import { createAI } from "agents/models/pi-ai";

type ChatMessage = { role: "user" | "assistant"; content: string };
type Binding = Parameters<typeof createAI>[0]["binding"];

/** A fresh, in-memory Pi agent per request. No tool or persistent session is enabled. */
export async function generateWithPi(options: {
  binding: Binding;
  model: string;
  system: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
}): Promise<string> {
  if (!options.messages.length || options.messages.at(-1)?.role !== "user") {
    throw new Error("Pi requires a final user message");
  }
  if (options.signal?.aborted) throw new Error("Pi request was aborted");
  const ai = createAI({ binding: options.binding });
  const now = Date.now();
  const previous: AgentMessage[] = options.messages.slice(0, -1).map((message) =>
    message.role === "user"
      ? { role: "user", content: message.content, timestamp: now }
      : {
          role: "assistant",
          content: [{ type: "text", text: message.content }],
          api: "cloudflare-ai",
          provider: "cloudflare",
          model: options.model,
          usage: {
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
          },
          stopReason: "stop",
          timestamp: now,
        },
  );
  const agent = new Agent({
    initialState: {
      systemPrompt: options.system,
      model: ai(options.model, { chatTemplateKwargs: { enable_thinking: false } }),
      messages: previous,
      tools: [],
      thinkingLevel: "off",
    },
    streamFn: (model, context, streamOptions) =>
      ai.streamFn(model, context, { ...streamOptions, maxTokens: 650, temperature: 0.1 }),
  });
  // The agent passes its own signal to the model request, so aborting it stops generation.
  const abort = () => agent.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  try {
    await agent.prompt(options.messages.at(-1)!.content);
  } finally {
    options.signal?.removeEventListener("abort", abort);
  }
  const reply = agent.state.messages.at(-1);
  if (
    agent.state.errorMessage ||
    reply?.role !== "assistant" ||
    reply.stopReason === "error" ||
    reply.stopReason === "aborted"
  ) {
    throw new Error("Pi model request failed");
  }
  const text = reply.content
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
  if (!text.trim()) throw new Error("Pi returned no answer text");
  return text;
}
