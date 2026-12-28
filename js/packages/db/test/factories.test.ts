import { afterAll, beforeAll, test } from "vitest"
import metadata from "../src/generated/metadata.json" with { type: "json" }
import type { DB } from "../src/index.ts"
import { create, inRollback, useTestDatabase } from "../src/testing/index.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
}, 60_000)
afterAll(() => drop())

// Une ligne par motif de notification : la seconde demande un autre motif.
const ONE_PER_VALUE = ["push_motive_settings"]

test.each(Object.keys(metadata))("une ligne valide de %s se crée toute seule, deux fois", (table) =>
  inRollback(async () => {
    await create(table as keyof DB)
    if (!ONE_PER_VALUE.includes(table)) await create(table as keyof DB)
  })(),
)
