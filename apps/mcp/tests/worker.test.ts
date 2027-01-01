import { describe, expect, it, vi } from "vitest";
import worker from "../src/worker";

const id = "11111111-1111-4111-8111-111111111111";
const source = { id, revision: 1, title: "Fixture", date: "2026-01-01", body: "Approved text" };
const service = {
  searchAgentKnowledge: vi.fn(async () => [source]),
  getAgentSource: vi.fn(async (): Promise<typeof source | null> => source),
};
const env = { DIARY_KNOWLEDGE: service };

function call(method: string, params: object = {}) {
  return worker.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    env,
  );
}

async function result(response: Response) {
  const text = await response.text();
  return JSON.parse(
    response.headers.get("content-type")?.includes("text/event-stream")
      ? text.match(/^data: (.+)$/m)![1]
      : text,
  ).result;
}

describe("MCP worker", () => {
  it("restricts the endpoint to loopback, same-origin POST requests", async () => {
    expect((await worker.fetch(new Request("https://example.com/mcp"), env)).status).toBe(404);
    expect((await worker.fetch(new Request("http://localhost/other"), env)).status).toBe(404);
    expect((await worker.fetch(new Request("http://localhost/mcp"), env)).status).toBe(405);
    const request = new Request("http://localhost/mcp", {
      method: "POST",
      headers: { origin: "https://example.com" },
    });
    expect((await worker.fetch(request, env)).status).toBe(403);
  });

  it("exposes read-only tools and returns approved knowledge", async () => {
    const listed = await call("tools/list");
    expect(listed.headers.get("cache-control")).toBe("no-store");
    const tools = (await result(listed)).tools;
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual([
      "search_approved_diary",
      "read_approved_diary",
    ]);
    const response = await call("tools/call", {
      name: "search_approved_diary",
      arguments: { query: "Approved" },
    });
    expect((await result(response)).structuredContent).toEqual({ sources: [source] });
    expect(service.searchAgentKnowledge).toHaveBeenCalledWith(["approved"], undefined);
  });

  it("does not return revoked sources and reports service failures", async () => {
    service.getAgentSource.mockResolvedValueOnce(null);
    const revoked = await call("tools/call", {
      name: "read_approved_diary",
      arguments: { id, revision: 1 },
    });
    expect((await result(revoked)).structuredContent).toEqual({ source: null });
    service.searchAgentKnowledge.mockRejectedValueOnce(new Error("private backend detail"));
    const failed = await result(
      await call("tools/call", { name: "search_approved_diary", arguments: { query: "Approved" } }),
    );
    expect(failed.isError).toBe(true);
    expect(JSON.stringify(failed)).not.toContain("private backend detail");
  });
});
