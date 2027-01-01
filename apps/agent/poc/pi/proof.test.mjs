import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createTestServer } from "@cloudflare/test-server";
import { bindings } from "cf/config";

test("Pi and native runs expose validated results, deadlines and cancellation in workerd", async () => {
  const fixture = await readFile(new URL("./proof-provider.fixture.mjs", import.meta.url), "utf8");
  const server = createTestServer({
    remoteBindings: false,
    workers: [
      {
        projectDir: ".",
        envOverrides: {
          POC_TIMEOUT_MS: bindings.text("1500"),
          AI: bindings.worker({ worker: "proof-fixture", exportName: "FixtureProvider" }),
        },
      },
      {
        miniflareConfig: {
          name: "proof-fixture",
          compatibilityDate: "2025-09-02",
          compatibilityFlags: ["enable_abortsignal_rpc"],
          manifest: {
            mainModule: "index.js",
            modules: { "index.js": { type: "esm", contents: fixture } },
          },
        },
      },
    ],
  });
  try {
    await server.listen();
    const proof = server.getWorker("agent-pi-poc");
    const provider = server.getWorker("proof-fixture");
    const start = (engine, sample, signal) =>
      proof.fetch(`/poc?engine=${engine}&case=${sample}`, {
        method: "POST",
        signal,
      });
    const events = async (response) =>
      (await response.text())
        .split("\n\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => JSON.parse(line.slice(6)));
    const state = async () => (await provider.fetch("/")).json();
    const refused = await proof.fetch("/poc", {
      method: "POST",
      headers: { Origin: "https://unrelated.example" },
    });
    assert.equal(refused.status, 403);
    const ids = new Set();
    for (const engine of ["native", "pi"]) {
      const initial = await state();
      const expired = await events(await start(engine, "portfolio"));
      assert.equal(expired.at(-1)?.type, "RUN_ERROR");
      assert.ok(!expired.some(({ type }) => type === "STATE_SNAPSHOT"));
      const before = await state();
      assert.equal(
        before.aborted,
        initial.aborted + 1,
        JSON.stringify({ engine, initial, before, expired }),
      );
      const client = new AbortController();
      const cancelled = await start(engine, "portfolio", client.signal);
      assert.equal(cancelled.status, 200);
      const reader = cancelled.body.getReader();
      const first = await reader.read();
      assert.match(new TextDecoder().decode(first.value), /RUN_STARTED/);
      for (let attempt = 0; attempt < 20 && (await state()).started === before.started; attempt++)
        await delay(20);
      assert.equal((await state()).started, before.started + 1, `${engine} started the provider`);
      client.abort();
      await reader.cancel().catch(() => {});
      for (let attempt = 0; attempt < 20 && (await state()).aborted === before.aborted; attempt++)
        await delay(20);
      assert.equal((await state()).aborted, before.aborted + 1, `${engine} aborted the provider`);
      const recovered = await events(await start(engine, "diary"));
      const report = recovered.find(({ type }) => type === "STATE_SNAPSHOT")?.snapshot;
      assert.equal(recovered.at(-1)?.type, "RUN_FINISHED", JSON.stringify(recovered));
      assert.equal(report.factual, true);
      assert.equal(report.a2ui, true);
      assert.equal(report.modelCalls, engine === "pi" ? 2 : 1);
      assert.equal(report.toolCalls, engine === "pi" ? 1 : 0);
      assert.equal(
        recovered.filter(({ type }) => type === "TOOL_CALL_END").length,
        report.toolCalls,
      );
      assert.equal(report.usage.length, report.modelCalls);
      assert.ok(!ids.has(recovered[0].runId));
      ids.add(recovered[0].runId);
    }
  } finally {
    await server.close();
  }
});
