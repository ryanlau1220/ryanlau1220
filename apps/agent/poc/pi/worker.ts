import { Agent, type AgentTool, type StreamFn } from "@earendil-works/pi-agent-core";
import { obj, str } from "@earendil-works/pi-schema";
import { type AISettings, createAI } from "agents/models/pi-ai";
import { createAnswerSurface, isAnswerSurface } from "../../src/a2ui";
import { cases, type Fixture } from "./fixtures";

const evidenceInstructions =
  'Answer about Ryan in the third person using only approved evidence. Return JSON with an "answer" string and a "citations" array of evidence IDs.';

const modelId = "@cf/google/gemma-4-26b-a4b-it";
const limit = 512;
const toolName = "lookup_approved_evidence";
type AiBinding = Extract<AISettings, { binding: unknown }>["binding"];
type Env = { AI: AiBinding; POC_TIMEOUT_MS?: string };
type Report = {
  answer: string;
  citations: string[];
  factual: boolean;
  a2ui: boolean;
  model: string;
};
type Progress = (type: string, properties?: Record<string, unknown>) => void;

function checkAnswer(raw: string, fixture: Fixture): Report {
  const text = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  const decoded = JSON.parse(text) as { answer?: unknown; citations?: unknown };
  if (
    typeof decoded?.answer !== "string" ||
    !decoded.answer.trim() ||
    decoded.answer.length > 1200 ||
    !Array.isArray(decoded.citations) ||
    decoded.citations.length !== 1 ||
    decoded.citations[0] !== fixture.id
  ) {
    throw new Error("The response did not cite its approved fixture");
  }
  const surface = createAnswerSurface(decoded.answer, []);
  const lowerAnswer = decoded.answer.toLowerCase();
  return {
    answer: decoded.answer,
    citations: [fixture.id],
    factual: fixture.expected.every((fact) => lowerAnswer.includes(fact.toLowerCase())),
    a2ui: isAnswerSurface(surface, decoded.answer),
    model: modelId,
  };
}

async function runNative(env: Env, fixture: Fixture, signal: AbortSignal, emit: Progress) {
  emit("STEP_STARTED", { stepName: "native-generation" });
  const response = await env.AI.run(
    modelId,
    {
      messages: [
        {
          role: "system",
          content: `${evidenceInstructions}\nEvidence id ${fixture.id}: ${fixture.evidence}`,
        },
        { role: "user", content: fixture.question },
      ],
      max_completion_tokens: limit,
      chat_template_kwargs: { enable_thinking: false },
      temperature: 0.1,
    },
    { signal },
  );
  signal.throwIfAborted();
  const output = response as {
    response?: unknown;
    choices?: { message?: { content?: unknown } }[];
    usage?: unknown;
  };
  emit("STEP_FINISHED", { stepName: "native-generation" });
  return {
    ...checkAnswer(String(output.response ?? output.choices?.[0]?.message?.content ?? ""), fixture),
    modelCalls: 1,
    toolCalls: 0,
    usage: [output.usage],
  };
}

async function runPi(
  env: Env,
  fixture: Fixture,
  signal: AbortSignal,
  emit: Progress,
  started: number,
) {
  const ai = createAI({ binding: env.AI });
  const model = ai(modelId, { maxTokens: limit, streamIdleTimeoutMs: 15_000 });
  let modelCalls = 0;
  let toolCalls = 0;
  let firstProviderTextMs: number | undefined;
  const tool: AgentTool<{ query: string }> = {
    name: toolName,
    label: "Look up the approved source",
    description: "Read the approved source that answers the current knowledge question.",
    parameters: obj({ query: str({ minLength: 1, maxLength: 180 }) }),
    outputSchema: {
      type: "object",
      properties: { id: { type: "string" }, evidence: { type: "string" } },
      required: ["id", "evidence"],
      additionalProperties: false,
    },
    async execute(_callId, { query }, toolSignal) {
      signal.throwIfAborted();
      toolSignal?.throwIfAborted();
      if (toolCalls) throw new Error("Tool budget exhausted");
      if (!query.trim()) throw new Error("The lookup needs a query");
      toolCalls++;
      const source = { id: fixture.id, evidence: fixture.evidence };
      return {
        content: [{ type: "text", text: JSON.stringify(source) }],
        details: source,
        structuredContent: source,
      };
    },
  };
  const streamFn: StreamFn = (currentModel, context, options) => {
    signal.throwIfAborted();
    if (++modelCalls > 2) throw new Error("Model budget exhausted");
    return ai.streamFn(currentModel, context, { ...options, maxTokens: limit, temperature: 0.1 });
  };
  const agent = new Agent({
    initialState: {
      model,
      thinkingLevel: "off",
      tools: [tool],
      systemPrompt: `${evidenceInstructions}\nCall ${toolName} exactly once before answering.`,
    },
    streamFn,
    toolExecution: "sequential",
    identity: { attribution: null },
    beforeToolCall: async () =>
      toolCalls ? { block: true, reason: "One lookup per request." } : undefined,
  });
  const stop = () => agent.abort();
  signal.addEventListener("abort", stop, { once: true });
  const unsubscribe = agent.subscribe((event) => {
    if (event.type === "tool_execution_start") {
      emit("TOOL_CALL_START", { toolCallId: event.toolCallId, toolCallName: event.toolName });
    }
    if (event.type === "tool_execution_end") {
      emit("TOOL_CALL_END", { toolCallId: event.toolCallId });
    }
    if (
      event.type === "message_update" &&
      event.assistantMessageEvent.type === "text_delta" &&
      toolCalls
    ) {
      firstProviderTextMs ??= performance.now() - started;
    }
  });
  try {
    signal.throwIfAborted();
    await agent.prompt(fixture.question);
    signal.throwIfAborted();
    const messages = agent.state.messages.filter((message) => message.role === "assistant");
    const final = messages.at(-1);
    if (toolCalls !== 1 || !final || final.stopReason !== "stop")
      throw new Error("Pi did not finish an approved lookup");
    const raw = final.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");
    return {
      ...checkAnswer(raw, fixture),
      modelCalls,
      toolCalls,
      firstProviderTextMs,
      usage: messages.map(({ usage }) => usage),
    };
  } finally {
    unsubscribe();
    signal.removeEventListener("abort", stop);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    // This harness is for localhost experiments with fixed public fixtures.
    if (
      request.method !== "POST" ||
      url.pathname !== "/poc" ||
      !["127.0.0.1", "localhost"].includes(url.hostname)
    ) {
      return new Response("Not found", { status: 404 });
    }
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== url.origin) {
      return new Response("Forbidden", { status: 403 });
    }
    const name = url.searchParams.get("case") ?? "diary";
    const engine = url.searchParams.get("engine") ?? "pi";
    if (!Object.hasOwn(cases, name) || (engine !== "pi" && engine !== "native"))
      return new Response("Invalid fixture", { status: 400 });
    const fixture = cases[name as keyof typeof cases];
    const configuredTimeout = Number(env.POC_TIMEOUT_MS);
    const timeout =
      Number.isInteger(configuredTimeout) && configuredTimeout > 0
        ? Math.min(configuredTimeout, 35_000)
        : 35_000;
    const disconnected = new AbortController();
    const signal = AbortSignal.any([
      request.signal,
      disconnected.signal,
      AbortSignal.timeout(timeout),
    ]);
    const started = performance.now();
    const runId = crypto.randomUUID();
    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        const write = (frame: string) => {
          if (request.signal.aborted || disconnected.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(frame));
          } catch {
            disconnected.abort();
          }
        };
        const emit: Progress = (type, properties = {}) =>
          write(`data: ${JSON.stringify({ type, ...properties })}\n\n`);
        emit("RUN_STARTED", { threadId: runId, runId });
        const heartbeat = setInterval(
          () => write(": keep-alive\n\n"),
          Math.min(2_000, timeout / 4),
        );
        const run = async () => {
          try {
            const result =
              engine === "pi"
                ? await runPi(env, fixture, signal, emit, started)
                : await runNative(env, fixture, signal, emit);
            emit("STATE_SNAPSHOT", {
              snapshot: { ...result, elapsedMs: performance.now() - started, engine, case: name },
            });
            emit("RUN_FINISHED", { threadId: runId, runId });
          } catch (error) {
            emit("RUN_ERROR", {
              message: error instanceof Error ? error.message : "Proof of concept failed",
            });
          } finally {
            clearInterval(heartbeat);
            if (!disconnected.signal.aborted) controller.close();
          }
        };
        ctx.waitUntil(run());
      },
      cancel() {
        disconnected.abort();
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
    });
  },
};
