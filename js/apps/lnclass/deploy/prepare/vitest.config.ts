// Les tests de la préparation : pnpm exec vitest run --config deploy/prepare/vitest.config.ts, depuis apps/lnclass.
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const APP = fileURLToPath(new URL("../..", import.meta.url))
const RAILS = join(APP, "../../..")

export default defineConfig({
  root: APP,
  resolve: { alias: { "@figures": join(RAILS, "app/javascript/lib/figures"), "@fonts": join(RAILS, "app/assets/fonts") } },
  test: { include: ["deploy/prepare/*.test.ts"], maxWorkers: 1, testTimeout: 60_000, hookTimeout: 60_000 },
})
