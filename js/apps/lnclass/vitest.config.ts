import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const RAILS = fileURLToPath(new URL("../../../", import.meta.url))

export default defineConfig({
  resolve: { alias: { "@figures": join(RAILS, "app/javascript/lib/figures"), "@fonts": join(RAILS, "app/assets/fonts") } },
  test: { include: ["test/**/*.test.ts", "test/**/*.test.tsx"], maxWorkers: 2, testTimeout: 20_000, hookTimeout: 60_000 },
})
