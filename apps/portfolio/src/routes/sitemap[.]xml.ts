import { createFileRoute } from "@tanstack/react-router";
import { EVENTS, PROJECTS } from "@workspace/portfolio-catalog";
import { readSiteConfig } from "../server/site-config";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const { siteUrl } = readSiteConfig(request.url);
        const featuredPaths = [
          ...PROJECTS.filter((project) => project.pinned).map(
            (project) => `/projects/${project.id}`,
          ),
          ...EVENTS.filter((event) => event.featured).map((event) => `/timeline/${event.id}`),
        ];
        const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteUrl}/</loc>
  </url>
${featuredPaths.map((path) => `  <url>\n    <loc>${siteUrl}${path}</loc>\n  </url>`).join("\n")}
</urlset>
`;
        return new Response(body, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
