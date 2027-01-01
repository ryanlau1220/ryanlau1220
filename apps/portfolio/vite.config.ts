import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { bindings } from "cf/config";
import { defineConfig, loadEnv } from "vite";

const config = defineConfig(({ command, mode }) => ({
  resolve: { tsconfigPaths: true },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [{ name: "three-core", test: /three[\\/]build[\\/]three\.core\.js$/ }],
            },
          },
        },
      },
    },
  },

  plugins: [
    devtools(),
    // Each app gets its own debugger port so both can run together under `pnpm dev`.
    cloudflare({
      viteEnvironment: { name: "ssr" },
      inspectorPort: 0,
      persistState: { path: ".wrangler/state" },
      config: (config) => {
        if (command !== "serve") return config;
        const local = loadEnv(mode, process.cwd(), "");
        const keys = [
          "SITE_URL",
          "DIARY_URL",
          "AGENT_URL",
          "DOCS_URL",
          "CF_ANALYTICS_TOKEN",
          "TURNSTILE_SITE_KEY",
          "VISITOR_LOG_HOSTNAME",
          "CONTACT_FROM",
          "CONTACT_TO",
        ];
        const vars = Object.fromEntries(
          keys.filter((key) => key in local).map((key) => [key, bindings.text(local[key])]),
        );
        return { ...config, worker: { ...config.worker, env: { ...config.worker.env, ...vars } } };
      },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
}));

export default config;
