import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { bindings } from "cf/config";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => ({
  plugins: [
    cloudflare({
      inspectorPort: 0,
      persistState: { path: ".wrangler/state" },
      config: (config) => {
        if (command !== "serve") return config;
        const local = loadEnv(mode, process.cwd(), "");
        const keys = ["TURNSTILE_SITE_KEY", "AI_GATEWAY_ID"];
        const vars = Object.fromEntries(
          keys.filter((key) => key in local).map((key) => [key, bindings.text(local[key])]),
        );
        return { ...config, worker: { ...config.worker, env: { ...config.worker.env, ...vars } } };
      },
    }),
    react(),
  ],
  server: { port: 3002, strictPort: true },
}));
