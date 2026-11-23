import { describe, expect, it, vi } from "vitest";
import worker from "../src/worker";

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
  it("only returns citations from retrieved sources", async () => {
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
    const body = (await response.json()) as { citations: { id: string }[] };
    expect(response.status).toBe(200);
    expect(body.citations.map((citation) => citation.id)).toEqual(["resume-4"]);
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
});
