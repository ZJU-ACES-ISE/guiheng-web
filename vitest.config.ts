import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["tests/native/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/native/setup.ts"],
    restoreMocks: true,
  },
});
