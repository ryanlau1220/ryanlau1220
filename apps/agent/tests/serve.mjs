// Serve the built client only. Tests intercept every API and external verification call.

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";

const root = resolve(".cloudflare/output/v1/workers/default/assets");
const headersFile = await readFile(resolve("public/_headers"), "utf8");
const csp = headersFile.match(/^\s*Content-Security-Policy:\s*(.+)$/im)?.[1];
if (!csp) throw new Error("Production Content-Security-Policy is missing");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const path = resolve(join(root, pathname === "/" ? "index.html" : pathname));
  if (!path.startsWith(`${root}/`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const content = await readFile(path);
    response
      .writeHead(200, {
        "content-type": mime[extname(path)] ?? "application/octet-stream",
        "content-security-policy": csp,
      })
      .end(content);
  } catch {
    response.writeHead(404).end();
  }
}).listen(3102, "127.0.0.1");
