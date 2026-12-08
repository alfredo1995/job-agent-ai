import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    alias: {
      "@": "/src",
    },
  },
  resolve: {
    alias: {
      "@": "./src",
    },
  },
});
