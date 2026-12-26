import assert from "node:assert/strict";
import { glob, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { unstable_getMiniflareWorkerOptions } from "wrangler";

// Use the workerd simulator bundled with the version of Wrangler that built this application.
const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("wrangler"))(
  "miniflare",
);
const origin = "https://portfolio.test";
const contactPath = "/api/contact";
const guestbookPath = "/api/guestbook";
const livePath = `${guestbookPath}/live`;

test("Cloudflare contact and live guestbook work through the built Portfolio Worker", async () => {
  const { workerOptions, main } = unstable_getMiniflareWorkerOptions("dist/server/wrangler.json");
  const modulesRoot = dirname(main);
  const modules = [{ type: "ESModule", path: main }];
  for await (const file of glob("assets/**/*.js", { cwd: modulesRoot })) {
    modules.push({ type: "ESModule", path: resolve(modulesRoot, file) });
  }
  delete workerOptions.modulesRules;
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      ...workerOptions,
      modules,
      modulesRoot,
      serviceBindings: {},
      bindings: {
        ...workerOptions.bindings,
        TURNSTILE_SECRET_KEY: "fixture-secret",
        VISITOR_LOG_HOSTNAME: "portfolio.test",
        VISITOR_LOG_RATE_LIMIT_SALT: "fixture-salt",
      },
      async outboundService(request) {
        assert.equal(request.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
        const form = await request.formData();
        const action = form.get("response");
        return Response.json({ success: true, action, hostname: "portfolio.test" });
      },
    }),
  );
  const request = (path, options) => runtime.dispatchFetch(`${origin}${path}`, options);
  const post = (path, data, headers) =>
    request(path, {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...headers },
      body: JSON.stringify(data),
    });

  try {
    const db = await runtime.getD1Database("VISITOR_LOG_DB");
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
    await runtime.dispose();
  }
});
