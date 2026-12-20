import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  resolve: { tsconfigPaths: true },
  server: { port: 3001, strictPort: true },
  plugins: [
    // Each app gets its own debugger port so both can run together under `pnpm dev`.
    cloudflare({
      viteEnvironment: { name: "ssr" },
      inspectorPort: 0,
      config: (config) => {
        if (command !== "serve") return;
        const testIndex = process.env.DIARY_DEV_VECTOR_INDEX;
        config.vectorize =
          testIndex && testIndex !== "diary-knowledge"
            ? [{ binding: "DIARY_VECTOR", index_name: testIndex, remote: true }]
            : [];
        if (config.ai && (process.env.DIARY_REMOTE_AI === "1" || config.vectorize.length)) {
          config.ai.remote = true;
        } else {
          delete config.ai;
        }
      },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
}));
