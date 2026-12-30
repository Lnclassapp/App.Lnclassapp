import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ClassroomGapsQuery } from "#server/infrastructure/assessment/queries/classroom-gaps-query.ts"
import { database, done, exerciseWith, gap as gapRow, leave, publishedEssential, queriesOf, student, update } from "./support.ts"

database()
const at = (year: number, month: number, day: number, hour = 9, minute = 0): Date => new Date(Date.UTC(year, month - 1, day, hour, minute))
const query = new ClassroomGapsQuery()

async function setup() {
  const course = await create("courses", { status: "published", name: "Géométrie" })
  const essential = async (name: string, attributes: { course_id?: number; status?: string } = {}) => {
    const row = await publishedEssential({ course_id: course.id, ...attributes })
    await update("essentials", row.id, { name })
    return row
  }
  const thales = await essential("Théorème de Thalès")
  const source = await exerciseWith({ essential_id: thales.id }, 1)
  const classroom = await create("classrooms")
  const awa = await student(classroom.id, { first_name: "Awa", last_name: "Bamba" })
  const bintou = await student(classroom.id, { first_name: "Bintou", last_name: "Diallo" })
  const yao = await student(classroom.id, { first_name: "Yao", last_name: "Kouassi" })
  const gap = async (studentId: number, attributes: Parameters<typeof gapRow>[2] = {}, essentialId = thales.id) => {
    const exercise = essentialId === thales.id ? source : await exerciseWith({ essential_id: essentialId }, 1)
    return gapRow(studentId, essentialId, { source_session_id: (await done(studentId, exercise.id, 30)).id, ...attributes })
  }
  const summary = (courseSlugs = [course.slug], showRoster = true) =>
    query.summary({ classroomPublicId: classroom.public_id, courseSlugs, showRoster })
  const detail = (input: { essentialSlug?: string; schoolYear?: string; showRoster?: boolean } = {}) =>
    query.detail({
      classroomPublicId: classroom.public_id,
      courseSlug: course.slug,
      essentialSlug: thales.slug,
      schoolYear: "2026-2027",
      showRoster: true,
      ...input,
    })
  const detailsForCourse = () =>
    query.detailsForCourse({ classroomPublicId: classroom.public_id, courseSlug: course.slug, schoolYear: "2026-2027" })
  return { course, essential, thales, classroom, awa, bintou, yao, gap, summary, detail, detailsForCourse }
}
const counts = (rows: { essentialName: string; pendingCount: number }[] | null) => rows?.map((row) => [row.essentialName, row.pendingCount])

describe("ClassroomGapsQuery", () => {
  it(
    "summary : une ligne par fiche à revoir, par nombre d'élèves puis par nom",
    inRollback(async () => {
      const { course, essential, thales, awa, bintou, yao, gap, summary } = await setup()
      await gap(awa.id)
      await gap(bintou.id)
      await gap(yao.id, { status: "remediated" })
      const pythagore = await essential("Pythagore")
      const angles = await essential("Angles")
      await gap(awa.id, {}, pythagore.id)
      await gap(bintou.id, {}, pythagore.id)
      await gap(yao.id, {}, angles.id)

      const rows = await summary()
      expect(counts(rows)).toEqual([
        ["Pythagore", 2],
        ["Théorème de Thalès", 2],
        ["Angles", 1],
      ])
      expect(rows?.[1]).toMatchObject({ essentialSlug: thales.slug, courseSlug: course.slug })
    }),
  )

  it(
    "summary : les seuls cours donnés, les fiches publiées de cours publiés",
    inRollback(async () => {
      const { course, essential, awa, gap, summary } = await setup()
      await gap(awa.id)
      const physics = await create("courses", { status: "published" })
      await gap(awa.id, {}, (await essential("Lentilles", { course_id: physics.id })).id)
      await gap(awa.id, {}, (await essential("Brouillon", { status: "draft" })).id)
      const hidden = await create("courses", { status: "draft" })
      await gap(awa.id, {}, (await essential("Fiche d'un cours caché", { course_id: hidden.id })).id)

      expect(counts(await summary())).toEqual([["Théorème de Thalès", 1]])
      const all = await summary([course.slug, physics.slug, hidden.slug])
      expect(all?.map((row) => row.essentialName).sort()).toEqual(["Lentilles", "Théorème de Thalès"])
      expect(await summary([])).toEqual([])
    }),
  )

  it(
    "un élève parti ou anonymisé n'est ni compté ni nommé",
    inRollback(async () => {
      const { awa, bintou, yao, gap, summary, detail } = await setup()
      await gap(awa.id)
      await gap(bintou.id)
      await gap(yao.id, { status: "remediated", resolved_at: at(2026, 10, 14) })
      await leave(bintou.id)
      await update("users", yao.id, { anonymized_at: new Date() })
      await gap((await student((await create("classrooms")).id)).id)

      expect(counts(await summary())).toEqual([["Théorème de Thalès", 1]])
      expect(await detail()).toMatchObject({ pending: [{ displayName: "Awa Bamba", studentId: awa.id }], lifted: [] })
    }),
  )

  it(
    "detail : à revoir de la plus ancienne, avec ses échecs ; levées cette année de la plus récente, les deux statuts",
    inRollback(async () => {
      const { classroom, essential, awa, bintou, yao, gap, detail } = await setup()
      await gap(bintou.id, { created_at: at(2026, 10, 13, 8) })
      await gap(awa.id, { created_at: at(2026, 10, 12, 8), failed_sessions_count: 3 })
      await gap(yao.id, { status: "self_corrected", resolved_at: at(2026, 10, 14) })
      const late = await student(classroom.id, { first_name: "Koffi", last_name: "Yao" })
      await gap(late.id, { status: "remediated", resolved_at: at(2026, 10, 15) })
      await gap(late.id, { status: "remediated", resolved_at: at(2026, 6, 20) })
      await gap(awa.id, {}, (await essential("Autre")).id)

      expect(await detail()).toEqual({
        pending: [
          { displayName: "Awa Bamba", openedOn: "2026-10-12", failedSessionsCount: 3, studentId: awa.id },
          { displayName: "Bintou Diallo", openedOn: "2026-10-13", failedSessionsCount: 1, studentId: bintou.id },
        ],
        lifted: [
          { displayName: "Koffi Yao", resolvedOn: "2026-10-15" },
          { displayName: "Yao Kouassi", resolvedOn: "2026-10-14" },
        ],
      })
    }),
  )

  it(
    "detail : deux lacunes de la même milliseconde se rangent à la microseconde",
    inRollback(async () => {
      const { awa, bintou, gap, detail } = await setup()
      const first = await gap(awa.id)
      const second = await gap(bintou.id)
      const day = "2026-10-12 08:00:00.123"
      await update("knowledge_gaps", first.id, { created_at: `${day}900` })
      await update("knowledge_gaps", second.id, { created_at: `${day}100` })
      expect((await detail())?.pending.map((row) => row.displayName)).toEqual(["Bintou Diallo", "Awa Bamba"])

      await update("knowledge_gaps", first.id, { status: "remediated", resolved_at: `${day}900` })
      await update("knowledge_gaps", second.id, { status: "remediated", resolved_at: `${day}100` })
      expect((await detail())?.lifted.map((row) => row.displayName)).toEqual(["Awa Bamba", "Bintou Diallo"])
    }),
  )

  it(
    "detail : l'année scolaire de la classe, de septembre à août",
    inRollback(async () => {
      const { awa, bintou, yao, gap, detail } = await setup()
      await gap(awa.id, { status: "remediated", resolved_at: at(2026, 8, 31, 23) })
      await gap(bintou.id, { status: "remediated", resolved_at: at(2026, 9, 1, 0, 30) })
      await gap(yao.id, { status: "remediated", resolved_at: at(2027, 9, 1, 0, 30) })

      expect((await detail())?.lifted.map((row) => row.displayName)).toEqual(["Bintou Diallo"])
      expect((await detail({ schoolYear: "2025-2026" }))?.lifted.map((row) => row.displayName)).toEqual(["Awa Bamba"])
    }),
  )

  it(
    "detail : une fiche sans lacune ou inconnue a deux groupes vides",
    inRollback(async () => {
      const { essential, awa, gap, detail } = await setup()
      await gap(awa.id, {}, (await essential("Autre")).id)

      expect(await detail()).toEqual({ pending: [], lifted: [] })
      expect(await detail({ essentialSlug: "inconnue" })).toEqual({ pending: [], lifted: [] })
    }),
  )

  it(
    "detailsForCourse : un détail par fiche qui a une ligne, comme detail, en une requête",
    inRollback(async () => {
      const { essential, thales, awa, bintou, yao, gap, detail, detailsForCourse } = await setup()
      const angles = await essential("Angles")
      await essential("Sans lacune")
      await gap(bintou.id, { created_at: at(2026, 10, 13, 8) })
      await gap(awa.id, { created_at: at(2026, 10, 12, 8), failed_sessions_count: 3 })
      await gap(yao.id, { status: "remediated", resolved_at: at(2026, 10, 14) })
      await gap(yao.id, { status: "self_corrected", resolved_at: at(2026, 6, 20) }, angles.id)
      await gap(awa.id, { status: "remediated", resolved_at: at(2026, 10, 1) }, angles.id)
      await gap((await student((await create("classrooms")).id)).id)
      const other = await create("courses", { status: "published" })
      await gap(awa.id, {}, (await essential("Lentilles", { course_id: other.id })).id)

      const { result, statements } = await queriesOf(detailsForCourse)
      expect(statements).toHaveLength(1)
      expect(result).toEqual(
        new Map([
          [thales.slug, await detail()],
          [angles.slug, await detail({ essentialSlug: angles.slug })],
        ]),
      )
      expect(result.get(thales.slug)?.pending.map((row) => row.displayName)).toEqual(["Awa Bamba", "Bintou Diallo"])
      expect(result.get(angles.slug)?.lifted.map((row) => row.displayName)).toEqual(["Awa Bamba"])
    }),
  )

  it(
    "detailsForCourse : un élève parti, une vieille année, rien",
    inRollback(async () => {
      const { awa, bintou, gap, detailsForCourse } = await setup()
      await gap(awa.id)
      await gap(bintou.id, { status: "remediated", resolved_at: at(2025, 10, 14) })
      await leave(awa.id)

      expect(await detailsForCourse()).toEqual(new Map())
    }),
  )

  it(
    "sans showRoster, rien n'est lu ; sinon une requête par méthode, quel que soit le nombre d'élèves",
    inRollback(async () => {
      const { classroom, awa, yao, gap, summary, detail } = await setup()
      await gap(awa.id)
      await gap(yao.id, { status: "remediated", resolved_at: at(2026, 10, 14) })
      const hidden = await queriesOf(async () => [await summary(undefined, false), await detail({ showRoster: false })])
      expect(hidden).toEqual({ result: [null, null], statements: [] })

      for (let index = 0; index < 5; index++) await gap((await student(classroom.id)).id)
      const read = await queriesOf(() => summary())
      expect([read.statements.length, read.result?.[0]?.pendingCount]).toEqual([1, 6])
      const named = await queriesOf(() => detail())
      expect([named.statements.length, named.result?.pending.length]).toEqual([1, 6])
    }),
  )
})
