import cases from "./cases.json" with { type: "json" };

export default class LocalAgentProvider {
  id() {
    return "local-agent";
  }

  async callApi(caseId) {
    const url = new URL("/api/chat", process.env.AGENT_EVAL_URL ?? "http://127.0.0.1:3002");
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      return {
        error: "AGENT_EVAL_URL must point to a loopback HTTP Worker with Turnstile test keys.",
      };
    const testCase = cases.find(({ id }) => id === caseId);
    if (!testCase) return { error: "Unknown Agent evaluation case." };

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url.origin },
      body: JSON.stringify({
        messages: testCase.messages,
        turnstileToken: "XXXX.DUMMY.TOKEN.XXXX",
      }),
      signal: AbortSignal.timeout(40_000),
      redirect: "error",
    });
    if (!response.ok) return { error: `Local Agent returned HTTP ${response.status}.` };
    return { output: await response.json() };
  }
}
