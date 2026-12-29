import { db, transaction } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { AT, secondWaitsForFirst, withDatabase } from "../../identity/repositories/support.ts"

// Vraies transactions concurrentes : jamais dans inRollback, qui tient tout sur une seule connexion.
const repository = new ClassroomPlanRepository()

withDatabase()

it.each(["sans série", "avec une série"])(
  "deux membres posent la même ligne du barème au même instant (%s) : la dernière vaut",
  async (label) => {
    const levelId = (await create("levels")).id
    const seriesId = label === "sans série" ? null : (await create("series")).id
    const save = (count: number) => () =>
      transaction(() =>
        repository.save({
          entries: (["public", "private"] as const).map((schoolType) => ({ schoolType, levelId, seriesId, count })),
          at: AT,
        }),
      )

    await secondWaitsForFirst(save(3), save(5))

    const rows = await db().selectFrom("classroom_plan_entries").select(["school_type", "count"]).where("level_id", "=", levelId).execute()
    expect(rows.toSorted((a, b) => a.school_type.localeCompare(b.school_type))).toEqual([
      { school_type: "private", count: 5 },
      { school_type: "public", count: 5 },
    ])
  },
)
