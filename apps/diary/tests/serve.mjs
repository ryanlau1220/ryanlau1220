import { readFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { createTestServer } from "@cloudflare/test-server";
import { bindings } from "cf/config";
import { seed } from "./seed-local.mjs";

const project = process.argv[2] ?? "diary";
const port = Number(process.argv[3] ?? 3101);
const projectDirs = { diary: ".", portfolio: "../portfolio", docs: "../docs/worker" };
if (!Object.hasOwn(projectDirs, project)) throw new Error(`Unknown test project: ${project}`);
const values =
  project === "diary"
    ? Object.fromEntries(
        readFileSync(new URL("test.env", import.meta.url), "utf8")
          .split("\n")
          .map((line) => /^([A-Z_]+)="(.*)"$/.exec(line.trim()))
          .filter(Boolean)
          .map(([, key, value]) => [key, bindings.text(value)]),
      )
    : project === "portfolio"
      ? {
          TURNSTILE_SECRET_KEY: bindings.text(""),
          VISITOR_LOG_RATE_LIMIT_SALT: bindings.text(""),
        }
      : {};
const server = createTestServer({
  remoteBindings: false,
  workers: [{ projectDir: projectDirs[project], envOverrides: values }],
});
const { url } = await server.listen();
if (project === "diary") await seed(server.getWorker("diary"));
const proxy = createServer((socket) => {
  const upstream = connect(Number(url.port), url.hostname);
  socket.pipe(upstream).pipe(socket);
  socket.on("error", () => upstream.destroy());
  upstream.on("error", () => socket.destroy());
});
proxy.listen(port, "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    proxy.close();
    await server.close();
    process.exit();
  });
