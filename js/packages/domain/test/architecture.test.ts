import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"

const SOURCE = join(import.meta.dirname, "../src")
const ALLOWED = /^(\.{1,2}\/|node:crypto$)/

test("le domaine n'importe que le domaine", () => {
  const files = readdirSync(SOURCE, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"))
  const forbidden = files.flatMap((file) =>
    [...readFileSync(join(SOURCE, file), "utf8").matchAll(/^\s*(?:import|export)\b[^"']*?from\s+["']([^"']+)["']/gm)]
      .map((match) => match[1] ?? "")
      .filter((source) => !ALLOWED.test(source))
      .map((source) => `${file} → ${source}`),
  )
  expect(files.length).toBeGreaterThan(5)
  expect(forbidden).toEqual([])
})
