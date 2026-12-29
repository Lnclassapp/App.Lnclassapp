import { db, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { countOf } from "./support.ts"

const NOW = new Date("2026-09-28T12:00:00.000Z")
const NEXT = new Date("2026-09-28T12:01:00.000Z")
const repository = new ClassroomPlanRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const scenario = (run: (ids: { sixth: number; tle: number; d: number }) => Promise<void>) =>
  inRollback(async () => {
    const sixth = (await create("levels", { name: "6ème", cycle: "first" })).id
    const tle = (await create("levels", { name: "Tle", cycle: "second" })).id
    const d = (await create("series", { name: "D" })).id
    await create("level_series", { level_id: tle, series_id: d })
    await run({ sixth, tle, d })
  })

const entry = (schoolType: "public" | "private", levelId: number, seriesId: number | null, count: number) => ({
  schoolType,
  levelId,
  seriesId,
  count,
})

it(
  "un barème vide ; n'écrire rien n'écrit rien",
  scenario(async () => {
    await repository.save({ entries: [], at: NOW })
    expect((await repository.plan()).entries).toEqual([])
  }),
)

it(
  "ajoute, puis remplace le nombre des mêmes clés, et relit",
  scenario(async ({ sixth, tle, d }) => {
    await repository.save({
      entries: [entry("public", sixth, null, 4), entry("private", sixth, null, 2), entry("public", tle, d, 6)],
      at: NOW,
    })
    await repository.save({ entries: [entry("public", sixth, null, 5), entry("private", tle, d, 0)], at: NEXT })

    const plan = await repository.plan()
    expect([
      plan.count({ schoolType: "public", levelId: sixth }),
      plan.count({ schoolType: "private", levelId: sixth }),
      plan.count({ schoolType: "public", levelId: tle, seriesId: d }),
      plan.count({ schoolType: "private", levelId: tle, seriesId: d }),
    ]).toEqual([5, 2, 6, 0])
    expect(await countOf("classroom_plan_entries")).toBe(4)
    const row = await db()
      .selectFrom("classroom_plan_entries")
      .select(["created_at", "updated_at"])
      .where("school_type", "=", "public")
      .where("level_id", "=", sixth)
      .executeTakeFirstOrThrow()
    expect(row).toEqual({ created_at: NOW, updated_at: NEXT })
  }),
)

it(
  "changer un nombre ne touche ni un autre niveau, ni une autre série, ni l'entrée sans série",
  scenario(async ({ sixth, tle, d }) => {
    const c = (await create("series", { name: "C" })).id
    await repository.save({
      entries: [entry("public", sixth, null, 1), entry("public", tle, null, 2), entry("public", tle, c, 3), entry("public", tle, d, 4)],
      at: NOW,
    })
    await repository.save({ entries: [entry("public", tle, d, 9)], at: NEXT })
    const { entries } = await repository.plan()
    expect(entries.map(({ count }) => count).toSorted()).toEqual([1, 2, 3, 9])
  }),
)

it(
  "la base refuse un nombre hors de 0 à 30, un type inconnu et une seconde entrée de même clé",
  scenario(async ({ sixth, d }) => {
    const insert = (attributes: { count?: number; school_type?: string; series_id?: number } = {}) =>
      transaction(() => create("classroom_plan_entries", { school_type: "public", level_id: sixth, count: 1, ...attributes }), {
        requiresNew: true,
      })
    for (const bad of [{ count: 31 }, { count: -1 }, { school_type: "mixed" }]) {
      await expect(insert(bad)).rejects.toMatchObject({ code: "23514" })
    }
    await insert()
    await expect(insert()).rejects.toMatchObject({ code: "23505" })
    await insert({ series_id: d })
    await expect(insert({ series_id: d })).rejects.toMatchObject({ code: "23505" })
  }),
)

it(
  "un niveau ou une série supprimés emportent leurs entrées, et n'en sont jamais refusés",
  scenario(async ({ sixth, tle, d }) => {
    const { TaxonomyRepository } = await import("#server/infrastructure/catalog/repositories/taxonomy-repository.ts")
    const taxonomy = new TaxonomyRepository()
    await repository.save({ entries: [entry("public", sixth, null, 4), entry("public", tle, d, 6)], at: NOW })

    expect((await taxonomy.deleteLevel({ id: sixth })).ok).toBe(true)
    await taxonomy.unlink({ levelId: tle, seriesId: d })
    expect(await countOf("classroom_plan_entries")).toBe(1)
    expect((await taxonomy.deleteSeries({ id: d })).ok).toBe(true)
    expect(await countOf("classroom_plan_entries")).toBe(0)
  }),
)
