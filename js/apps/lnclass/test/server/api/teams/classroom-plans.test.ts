import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { ClassroomPlanDefaults } from "@lnclass/domain/classroom/entities/classroom-plan-defaults"
import { expect, it } from "vitest"
import type { ClassroomPlanModel } from "#contracts/teams/classroom-plans.ts"
import classroomPlans from "#server/api/teams/classroom-plans.routes.ts"
import { createClassroom, fetch, linkLevelSeries, seedReferential } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, invalid, modelOf, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(classroomPlans)

const PATH = "/api/teams/classroom-plan"
type Referential = Awaited<ReturnType<typeof seedReferential>>
const input = (given: Record<string, string> = {}) => ({ public_count: "5", private_count: "2", ...given })

/** Le référentiel de départ et le barème de l'ancien fichier, dans les deux types d'établissement. */
const scenario = (run: (referential: Referential) => Promise<void>) =>
  inRollback(async () => {
    const referential = await seedReferential()
    const { levels, series } = referential
    const pairs = await db().selectFrom("level_series").select(["level_id", "series_id"]).execute()
    for (const level of levels.values()) {
      const linked = [...series.values()].filter(({ id }) => pairs.some((pair) => pair.level_id === level.id && pair.series_id === id))
      for (const one of level.cycle === "first" ? [null] : linked)
        for (const [school_type, count] of Object.entries(ClassroomPlanDefaults.countsFor({ level, series: one }) ?? {}))
          await create("classroom_plan_entries", { school_type, level_id: level.id, series_id: one?.id ?? null, count })
    }
    await run(referential)
  })

const countsOf = async (level: { id: number }, series: { id: number } | null = null) => {
  const rows = await db()
    .selectFrom("classroom_plan_entries")
    .select(["count", "series_id"])
    .where("level_id", "=", level.id)
    .orderBy("school_type", "desc")
    .execute()
  return rows.filter(({ series_id }) => series_id === (series?.id ?? null)).map(({ count }) => count)
}

it(
  "réservé à l'équipe",
  scenario(async ({ levels }) => {
    await expectRights(`GET ${PATH}`, teamOnly(200))
    await expectRights(`GET ${PATH}/6eme/edit`, teamOnly(200))
    await expectRights(`GET ${PATH}/tle/d/edit`, teamOnly(200))
    await expectRights(`PATCH ${PATH}/6eme`, teamOnly(200), { body: input() })
    await expectRights(`PATCH ${PATH}/tle/d`, teamOnly(200), { body: input() })
    expect(await countsOf(fetch(levels, "6eme"))).toEqual([4, 2])
    expect(await countOf("audit_events")).toBe(0)
  }),
)

it(
  "une ligne par niveau du premier cycle et par couple lié, ses deux nombres et les totaux",
  scenario(async () => {
    const plan = await modelOf<ClassroomPlanModel>(await signInAs("team"), PATH)
    expect(plan.lines).toHaveLength(14)
    expect(plan.lines[0]).toEqual({
      key: "6eme",
      name: "6ème",
      levelName: "6ème",
      levelSlug: "6eme",
      seriesName: null,
      seriesSlug: null,
      unlinked: false,
      counts: { public: 4, private: 2 },
    })
    expect(plan.lines.find(({ key }) => key === "tle_d")).toMatchObject({
      name: "Tle D",
      seriesName: "D",
      counts: { public: 6, private: 3 },
    })
    expect(plan.totals).toEqual({ public: { first: 28, both: 77 }, private: { first: 12, both: 38 } })
    expect(plan.undefinedCount).toBe(0)
  }),
)

it(
  "un couple non défini est compté, un zéro reste un zéro, un niveau sans série est signalé",
  scenario(async ({ levels, series }) => {
    await linkLevelSeries(fetch(levels, "tle"), fetch(series, "a"))
    await db().deleteFrom("level_series").where("level_id", "=", fetch(levels, "1ere").id).execute()
    const second = fetch(levels, "2nde").id
    await db()
      .updateTable("classroom_plan_entries")
      .set({ count: 0 })
      .where("level_id", "=", second)
      .where("series_id", "=", fetch(series, "c").id)
      .execute()
    const team = await signInAs("team")

    const plan = await modelOf<ClassroomPlanModel>(team, PATH)
    const line = (key: string) => plan.lines.find((one) => one.key === key)
    expect(line("tle_a")?.counts).toEqual({ public: null, private: null })
    expect(line("2nde_c")?.counts).toEqual({ public: 0, private: 0 })
    expect(line("1ere")).toMatchObject({ unlinked: true, seriesName: null })
    expect(plan.undefinedCount).toBe(1)

    expect(await modelOf(team, `${PATH}/tle/a/edit`)).toMatchObject({ name: "Tle A", values: { public_count: null, private_count: null } })
    expect((await team.get(`${PATH}/1ere/edit`)).status).toBe(404)
  }),
)

it(
  "un référentiel vide : aucune ligne, des totaux à zéro",
  inRollback(async () => {
    expect(await modelOf(await signInAs("team"), PATH)).toEqual({
      lines: [],
      totals: { public: { first: 0, both: 0 }, private: { first: 0, both: 0 } },
      undefinedCount: 0,
    })
  }),
)

it(
  "la fiche d'une ligne porte ses deux nombres",
  scenario(async () => {
    expect(await modelOf(await signInAs("team"), `${PATH}/tle/d/edit`)).toEqual({
      name: "Tle D",
      levelSlug: "tle",
      seriesSlug: "d",
      values: { public_count: "6", private_count: "3" },
    })
  }),
)

it(
  "un changement s'écrit, une trace par nombre changé, et les classes déjà créées ne bougent pas",
  scenario(async ({ levels }) => {
    const sixth = fetch(levels, "6eme")
    await createClassroom({ level_id: sixth.id, name: "6ème 1" })
    const team = await signInAs("team")
    expect(await team.patch(`${PATH}/6eme`, input())).toMatchObject(said("Plan de « 6ème » enregistré."))
    expect(await countsOf(sixth)).toEqual([5, 2])
    expect(await audits()).toMatchObject([
      {
        action: "classroom_plan.changed",
        actor_id: team.user.id,
        subject_type: "Level",
        metadata: { school_type: "public", level: "6eme", series: null, from: 4, to: 5, source: "manual" },
      },
    ])
    expect(await db().selectFrom("classrooms").select("name").execute()).toEqual([{ name: "6ème 1" }])
    expect(await team.patch(`${PATH}/tle/d`, input())).toMatchObject(said("Plan de « Tle D » enregistré."))
  }),
)

it(
  "un nombre invalide est refusé sur son champ, sans rien écrire",
  scenario(async ({ levels, series }) => {
    const team = await signInAs("team")
    expect(await team.patch(`${PATH}/tle/d`, input({ public_count: "31", private_count: "2.5" }))).toMatchObject(
      invalid({ public_count: [expect.any(String)], private_count: [expect.any(String)] }),
    )
    expect((await team.patch(`${PATH}/tle/d`, {})).status).toBe(400)
    // Un champ d'une autre forme est ignoré, comme s'il manquait.
    expect(await team.patch(`${PATH}/tle/d`, { public_count: ["8"], private_count: "3" })).toMatchObject(
      invalid({ public_count: [expect.any(String)] }),
    )
    expect(await countsOf(fetch(levels, "tle"), fetch(series, "d"))).toEqual([6, 3])
    expect(await countOf("audit_events")).toBe(0)
  }),
)

it(
  "une ligne inconnue n'a ni fiche ni changement",
  scenario(async () => {
    const team = await signInAs("team")
    const replies = [await team.get(`${PATH}/tle/edit`), await team.get(`${PATH}/tle/a/edit`), await team.patch(`${PATH}/inconnu`, input())]
    expect(replies.map(({ status }) => status)).toEqual([404, 404, 404])
  }),
)
