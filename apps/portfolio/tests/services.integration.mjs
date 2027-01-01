import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createTestServer } from "@cloudflare/test-server";
import { bindings } from "cf/config";

const origin = "https://portfolio.test";
const contactPath = "/api/contact";
const guestbookPath = "/api/guestbook";
const livePath = `${guestbookPath}/live`;

test("Cloudflare contact and live guestbook work through the built Portfolio Worker", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    assert.equal(request.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const form = await request.formData();
    return Response.json({
      success: true,
      action: form.get("response"),
      hostname: "portfolio.test",
    });
  };
  const runtime = createTestServer({
    workers: [
      {
        projectDir: ".",
        envOverrides: {
          TURNSTILE_SECRET_KEY: bindings.text("fixture-secret"),
          VISITOR_LOG_HOSTNAME: bindings.text("portfolio.test"),
          VISITOR_LOG_RATE_LIMIT_SALT: bindings.text("fixture-salt"),
        },
      },
    ],
  });
  await runtime.listen();
  const worker = runtime.getWorker("portfolio");
  const request = (path, options) => worker.fetch(`${origin}${path}`, options);
  const post = (path, data, headers) =>
    request(path, {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...headers },
      body: JSON.stringify(data),
    });

  try {
    const db = (await worker.getEnv()).VISITOR_LOG_DB;
    const schema = await readFile("migrations/0001_visitor_log.sql", "utf8");
    await db.batch(
      schema
        .split(";")
        .map((sql) => sql.trim())
        .filter(Boolean)
        .map((sql) => db.prepare(sql)),
    );

    const contact = {
      name: "Portfolio fixture",
      email: "visitor@example.test",
      message: "Simulated delivery only",
      turnstileToken: "portfolio-contact",
    };
    assert.equal(
      (await post(contactPath, contact, { origin: "https://unrelated.test" })).status,
      403,
    );
    assert.equal(
      (await post(contactPath, { ...contact, turnstileToken: "visitor-log" })).status,
      403,
    );
    const delivery = await post(contactPath, contact);
    assert.equal(delivery.status, 200, await delivery.clone().text());
    assert.deepEqual(await delivery.json(), { success: true });

    const snapshot = await (await request(guestbookPath)).json();
    assert.deepEqual(snapshot.realtime, { path: livePath });
    assert.equal(
      (
        await request(livePath, {
          headers: { origin: "https://unrelated.test", upgrade: "websocket" },
        })
      ).status,
      403,
    );
    const live = await request(livePath, { headers: { origin, upgrade: "websocket" } });
    assert.equal(live.status, 101, live.status === 101 ? "" : await live.text());
    const socket = live.webSocket;
    assert.ok(socket);
    socket.accept();
    const message = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("No live comment received")), 3000);
      socket.addEventListener(
        "message",
        (event) => {
          clearTimeout(timeout);
          resolve(JSON.parse(event.data));
        },
        { once: true },
      );
    });
    const result = await post(guestbookPath, {
      author: "Portfolio fixture",
      message: "Local guestbook integration",
      turnstileToken: "visitor-log",
    });
    assert.equal(result.status, 200, await result.clone().text());
    const { entry } = await result.json();
    assert.deepEqual(await message, entry);
    assert.deepEqual((await (await request(guestbookPath)).json()).entries, [entry]);
    socket.close();
  } finally {
    globalThis.fetch = originalFetch;
    await runtime.close();
  }
});
