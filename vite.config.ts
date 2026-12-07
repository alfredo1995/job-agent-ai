import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^debug$/,
        replacement: "debug/src/browser.js",
      },
    ],
  },
  plugins: [
    vinext({
      cache: {
        data: kvDataAdapter(),
      },
    }),
    tailwindcss(),
    cloudflare({
      config: (config) => ({
        ...config,
        worker: {
          ...config.worker,
          compatibilityDate: "2026-12-06",
          compatibilityFlags: ["nodejs_compat"],
        },
      }),
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
