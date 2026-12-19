import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://docs.ryanlau1220.dev",
  integrations: [
    starlight({
      title: "Ryan Lau Engineering",
      sidebar: [
        { label: "Architecture", items: [{ autogenerate: { directory: "architecture" } }] },
        { label: "Benchmarks", items: [{ autogenerate: { directory: "benchmarks" } }] },
      ],
    }),
  ],
});
