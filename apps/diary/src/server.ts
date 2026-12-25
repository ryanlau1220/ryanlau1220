import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { diaryKnowledgePrefix } from "@workspace/api/diary";
import { readPublicKnowledge } from "./server/knowledge";
import { reconcileKnowledge } from "./server/knowledge-sync";
import { cleanupPhotos } from "./server/photo-cleanup";
import { reconcileVectors } from "./server/vector-sync";

export { AgentKnowledge, PortfolioKnowledge } from "./server/knowledge";

const startHandler = createStartHandler(defaultStreamHandler);

const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://github.com",
    "img-src 'self' data: blob: https://avatars.githubusercontent.com",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
    "connect-src 'self' blob: data: https://cloudflareinsights.com",
    "worker-src 'self' blob:",
    "media-src 'self' blob: data:",
  ].join("; "),
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
} as const;

function withSecurityHeaders(response: Response) {
  const headers = new Headers(response.headers);
  // Dynamic responses may contain owner data or content whose approval can be revoked.
  headers.set("Cache-Control", "private, no-store");
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

const server = createServerEntry({
  async fetch(request, options) {
    try {
      const path = new URL(request.url).pathname;
      if (request.method === "GET" && path.startsWith(diaryKnowledgePrefix)) {
        return withSecurityHeaders(
          await readPublicKnowledge(path.slice(diaryKnowledgePrefix.length)),
        );
      }
      return withSecurityHeaders(await startHandler(request, options));
    } catch (error) {
      if (error instanceof Response) return withSecurityHeaders(error);
      console.error(
        "Unhandled Diary request error.",
        error instanceof Error ? error.name : "UnknownError",
      );
      return withSecurityHeaders(
        new Response("The diary could not be opened. Please try again shortly.", {
          status: 500,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        }),
      );
    }
  },
});

export default {
  ...server,
  async scheduled() {
    await Promise.all([reconcileKnowledge().then(reconcileVectors), cleanupPhotos()]);
  },
};
