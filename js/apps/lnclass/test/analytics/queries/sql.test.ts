import { db } from "@lnclass/db"
import { expect, test } from "vitest"
import { MemoryCache } from "#server/infrastructure/analytics/queries/cache.ts"
import { Sql } from "#server/infrastructure/analytics/queries/sql.ts"
import { onTestDatabase } from "./support.ts"

onTestDatabase()

test("le filtre de classe ne joue que si l'établissement est donné", () => {
  const compiled = (schoolId: number | null, classroomId: number | null) => {
    const { sql, parameters } = Sql.scope({ schoolId, classroomId }).compile(db())
    return [sql.trim(), parameters]
  }
  expect(compiled(null, 3)).toEqual(["", []])
  expect(compiled(2, null)).toEqual(["AND school_id = $1", [2]])
  expect(compiled(2, 3)).toEqual(["AND school_id = $1 AND classroom_id = $2", [2, 3]])
})

test("le cache rend la valeur gardée jusqu'à son terme, null compris, puis relit", async () => {
  let reads = 0
  const load = async () => {
    reads += 1
    return null
  }
  const cache = new MemoryCache()
  await cache.fetch(["a", 1], 60_000, load)
  expect([await cache.fetch(["a", 1], 60_000, load), reads]).toEqual([null, 1])
  await cache.fetch(["a", 2], 0, load)
  await cache.fetch(["a", 2], 0, load)
  expect(reads).toBe(3)
})
