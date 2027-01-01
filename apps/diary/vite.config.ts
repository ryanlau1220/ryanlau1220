import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { bindings } from "cf/config";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => ({
  resolve: { tsconfigPaths: true },
  server: { port: 3001, strictPort: true },
  plugins: [
    // Each app gets its own debugger port so both can run together under `pnpm dev`.
    cloudflare({
      viteEnvironment: { name: "ssr" },
      inspectorPort: 0,
      persistState: { path: ".wrangler/state" },
      config: (config) => {
        if (command !== "serve") return config;
        const local = loadEnv(mode, process.cwd(), "");
        const localVars = Object.fromEntries(
          ["SITE_URL", "BETTER_AUTH_URL", "CF_ANALYTICS_TOKEN", "DIARY_ALLOW_PROVIDER_CALLS"]
            .filter((key) => key in local)
            .map((key) => [key, bindings.text(local[key])]),
        );
        const testIndex = process.env.DIARY_DEV_VECTOR_INDEX;
        const { DIARY_VECTOR: _vector, AI: _ai, ...env } = config.worker.env ?? {};
        const remoteVector = testIndex && testIndex !== "diary-knowledge";
        return {
          ...config,
          worker: {
            ...config.worker,
            env: {
              ...env,
              ...localVars,
              ...(remoteVector && {
                DIARY_VECTOR: bindings.vectorize({ name: testIndex, dev: { remote: true } }),
              }),
              ...((process.env.DIARY_REMOTE_AI === "1" || remoteVector) && {
                AI: bindings.ai({ dev: { remote: true } }),
              }),
            },
          },
        };
      },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
}));
