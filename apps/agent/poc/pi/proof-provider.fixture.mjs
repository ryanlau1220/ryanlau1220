import { WorkerEntrypoint } from "cloudflare:workers";

let started = 0;
let aborted = 0;
const usage = { prompt_tokens: 20, completion_tokens: 8, total_tokens: 28 };

export class FixtureProvider extends WorkerEntrypoint {
  async run(_model, input, options) {
    const question = JSON.stringify(input.messages.find(({ role }) => role === "user")?.content);
    if (question.includes("showcases")) {
      started++;
      await new Promise((_, reject) => {
        const signal = options.signal;
        const stop = () => {
          aborted++;
          reject(signal.reason);
        };
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop, { once: true });
      });
    }
    const answer = JSON.stringify({
      answer: "Diary uses D1 and Better Auth.",
      citations: ["diary-architecture"],
    });
    if (!input.stream) return { response: answer, usage };
    const hasToolResult = input.messages.some(({ role }) => role === "tool");
    const delta = hasToolResult
      ? { content: answer }
      : {
          tool_calls: [
            {
              index: 0,
              id: "fixture-lookup",
              type: "function",
              function: {
                name: "lookup_approved_evidence",
                arguments: JSON.stringify({ query: "Diary architecture" }),
              },
            },
          ],
        };
    const choices = [
      {
        index: 0,
        delta,
        finish_reason: hasToolResult ? "stop" : "tool_calls",
      },
    ];
    return new Response(`data: ${JSON.stringify({ choices, usage })}\n\ndata: [DONE]\n\n`, {
      headers: { "Content-Type": "text/event-stream" },
    });
  }
}

export default {
  fetch() {
    return Response.json({ started, aborted });
  },
};
