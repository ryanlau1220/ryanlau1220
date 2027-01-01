import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://docs.ryanlau1220.dev",
  integrations: [
    starlight({
      title: "Ryan's Documentation",
      favicon: "/favicon.svg",
      components: { Head: "./src/components/Head.astro" },
      sidebar: [
        { label: "Architecture", items: [{ autogenerate: { directory: "architecture" } }] },
        { label: "API", items: [{ autogenerate: { directory: "api" } }] },
        { label: "Benchmarks", items: [{ autogenerate: { directory: "benchmarks" } }] },
      ],
    }),
  ],
});
