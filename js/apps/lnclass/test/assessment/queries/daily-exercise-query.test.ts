import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { describe, expect, it } from "vitest"
import { DailyExerciseQuery } from "#server/infrastructure/assessment/queries/daily-exercise-query.ts"
import {
  assignment,
  database,
  done,
  exerciseWith,
  gap,
  join,
  leave,
  MINUTE,
  publishedEssential,
  queriesOf,
  session,
  student,
  update,
} from "./support.ts"

database()
// Le tour part du 2026-01-01 : le 2026-10-20 est le 292e jour, donc la 1re de deux matières (292 % 2 = 0).
const TUESDAY = "2026-10-20"
const at = (day: CalendarDate, hour: number, minute = 0): Date => new Date(startOfDay(day).getTime() + (hour * 60 + minute) * MINUTE)

async function setup() {
  const level = await create("levels", { name: "6e" })
  const classroom = await create("classrooms", { level_id: level.id })
  const awa = await student(classroom.id)
  const maths = await create("materials", { name: "Mathématiques", slug: "mathematiques", category: "science", position: 1 })
  const svt = await create("materials", { name: "SVT", slug: "svt", category: "science", position: 6 })
  const course = (materialId: number, levelId = level.id, attributes: { name?: string; status?: string; series_id?: number } = {}) =>
    create("courses", { material_id: materialId, level_id: levelId, status: "published", ...attributes })
  const inCourse = async (courseId: number, title: string) =>
    exerciseWith({ essential_id: (await publishedEssential({ course_id: courseId })).id, title }, 1)
  const numbers = await publishedEssential({ course_id: (await course(maths.id, level.id, { name: "Nombres" })).id })
  const fractions = await exerciseWith({ essential_id: numbers.id, title: "Les fractions" }, 1)
  const decimals = await exerciseWith({ essential_id: numbers.id, title: "Les décimaux" }, 1)
  const cell = await inCourse((await course(svt.id)).id, "La cellule")
  const daily = (today: CalendarDate = TUESDAY, studentId = awa.id) => new DailyExerciseQuery().call({ studentId, today })
  const complete = (exerciseId: number, startedAt: Date, attributes: Parameters<typeof done>[3] = {}) =>
    done(awa.id, exerciseId, 100, { started_at: startedAt, completed_at: new Date(startedAt.getTime() + 10 * MINUTE), ...attributes })
  return { level, classroom, awa, maths, svt, numbers, fractions, decimals, cell, course, inCourse, daily, complete }
}
const NOTHING = {
  state: "none",
  exercisePublicId: null,
  exerciseTitle: null,
  materialName: null,
  materialCategory: null,
  tomorrowMaterialName: null,
}

describe("DailyExerciseQuery", () => {
  it(
    "CA-8, CA-9 : le premier exercice non fait de la matière du jour, même commencé et laissé",
    inRollback(async () => {
      const { awa, fractions, daily } = await setup()
      const proposed = {
        state: "proposed",
        exercisePublicId: fractions.public_id,
        exerciseTitle: "Les fractions",
        materialName: "Mathématiques",
        materialCategory: "science",
        tomorrowMaterialName: null,
      }
      expect(await daily()).toEqual(proposed)
      await session(awa.id, fractions.id, { started_at: at(TUESDAY, 9) })
      expect(await daily()).toEqual(proposed)
    }),
  )

  it(
    "CA-10 : une fois fait, « Bravo, à demain ! » avec la matière de demain ; une remédiation n'y suffit pas",
    inRollback(async () => {
      const { awa, numbers, fractions, daily, complete } = await setup()
      await complete(fractions.id, at(TUESDAY, 9), { knowledge_gap_id: (await gap(awa.id, numbers.id)).id })
      expect((await daily()).state).toBe("proposed")

      await complete(fractions.id, at(TUESDAY, 10))
      expect(await daily()).toMatchObject({
        state: "done_today",
        exercisePublicId: fractions.public_id,
        materialName: "Mathématiques",
        tomorrowMaterialName: "SVT",
      })
    }),
  )

  it(
    "jamais un exercice d'un autre niveau ou d'une autre série ; après le départ ou l'archivage, son niveau reste le sien",
    inRollback(async () => {
      const { maths, course, inCourse, daily } = await setup()
      await db().updateTable("exercises").set({ status: "draft" }).execute()
      const [level, series] = [await create("levels", { name: "2nde" }), await create("series", { name: "C" })]
      const classroom = await create("classrooms", { level_id: level.id, series_id: series.id })
      const yao = await student(classroom.id)
      await inCourse((await course(maths.id, (await create("levels")).id)).id, "Autre niveau")
      await inCourse((await course(maths.id, level.id, { series_id: (await create("series", { name: "A" })).id })).id, "Autre série")
      expect(await daily(TUESDAY, yao.id)).toEqual(NOTHING)

      const own = await inCourse((await course(maths.id, level.id, { series_id: series.id })).id, "La sienne")
      const proposed = async () => (await daily(TUESDAY, yao.id)).exercisePublicId
      expect(await proposed()).toBe(own.public_id)
      await leave(yao.id)
      expect(await proposed()).toBe(own.public_id)
      await leave(yao.id, null)
      await update("classrooms", classroom.id, { status: "archived", archived_at: new Date() })
      expect(await proposed()).toBe(own.public_id)
    }),
  )

  it(
    "demain saute une matière sans candidat une fois l'exercice du jour fait",
    inRollback(async () => {
      const { fractions, decimals, cell, daily, complete } = await setup()
      await complete(cell.id, at(addDays(TUESDAY, -3), 9))
      await complete(decimals.id, at(addDays(TUESDAY, -2), 9))
      await complete(fractions.id, at(TUESDAY, 9))

      expect(await daily()).toMatchObject({ state: "done_today", tomorrowMaterialName: null })
    }),
  )

  it(
    "CA-12, CA-13 : une matière finie est sautée ; tout fini, ou sans classe, rien",
    inRollback(async () => {
      const { fractions, decimals, cell, daily, complete } = await setup()
      await complete(fractions.id, at(addDays(TUESDAY, -2), 9))
      await complete(decimals.id, at(addDays(TUESDAY, -1), 9))
      expect(await daily()).toMatchObject({ state: "proposed", exercisePublicId: cell.public_id, materialName: "SVT" })

      await complete(cell.id, at(addDays(TUESDAY, -3), 9))
      expect(await daily()).toEqual(NOTHING)
      expect(await daily(TUESDAY, (await student()).id)).toEqual(NOTHING)
    }),
  )

  it(
    "CA-14 : une session commencée à 23 h 50 et finie après minuit est du jour où elle commence",
    inRollback(async () => {
      const { fractions, decimals, cell, daily, complete } = await setup()
      const wednesday = addDays(TUESDAY, 1)
      await complete(fractions.id, at(TUESDAY, 23, 50), { completed_at: at(wednesday, 0, 10) })

      expect(await daily(TUESDAY)).toMatchObject({ state: "done_today", exercisePublicId: fractions.public_id })
      expect(await daily(wednesday)).toMatchObject({ state: "proposed", exercisePublicId: cell.public_id })
      expect(await daily(addDays(wednesday, 1))).toMatchObject({ state: "proposed", exercisePublicId: decimals.public_id })
    }),
  )

  it(
    "CA-15 : jamais un exercice donné dans une de ses classes ; archivé ou donné ailleurs, oui",
    inRollback(async () => {
      const { level, classroom, awa, numbers, fractions, decimals, daily } = await setup()
      await assignment(classroom.id, fractions.id)
      const club = await create("classrooms")
      await join(club.id, awa.id)
      await assignment(club.id, decimals.id)
      const other = await exerciseWith({ essential_id: numbers.id }, 1)
      await assignment(classroom.id, other.id, { status: "archived" })
      await assignment((await create("classrooms", { level_id: level.id })).id, other.id)

      expect(await daily()).toMatchObject({ state: "proposed", exercisePublicId: other.public_id })
    }),
  )

  it(
    "les matières de toutes ses classes de l'année, dans l'ordre du tableau",
    inRollback(async () => {
      const { awa, fractions, cell, course, inCourse, daily } = await setup()
      const club = await create("classrooms")
      await join(club.id, awa.id)
      const physics = await create("materials", { name: "Physique-Chimie", position: 5 })
      const current = await inCourse((await course(physics.id, club.level_id)).id, "Ohm")
      const lastYear = await create("classrooms", { school_year: "2024-2025" })
      await join(lastYear.id, awa.id)
      await inCourse((await course((await create("materials", { name: "Anglais", position: 2 })).id, lastYear.level_id)).id, "Hello")

      // [mathématiques, physique-chimie, svt] : 292 % 3 = 1, 293 % 3 = 2, 294 % 3 = 0.
      const rows = [await daily(), await daily(addDays(TUESDAY, 1)), await daily(addDays(TUESDAY, 2))]
      expect(rows.map((row) => row.exercisePublicId)).toEqual([current.public_id, cell.public_id, fractions.public_id])
    }),
  )

  it(
    "CA-17 : le tour suit materials.position ; à rang égal, le nom",
    inRollback(async () => {
      const { maths, svt, fractions, cell, daily } = await setup()
      await update("materials", svt.id, { position: 1 })
      await update("materials", maths.id, { position: 2 })
      expect((await daily()).exercisePublicId).toBe(cell.public_id)

      await update("materials", maths.id, { position: 1 })
      expect((await daily()).exercisePublicId).toBe(fractions.public_id)
    }),
  )

  it(
    "l'ordre du catalogue, publiés seulement ; un exercice de toute la leçon, sans notion, est proposé",
    inRollback(async () => {
      const { level, maths, course, inCourse, daily } = await setup()
      const algebra = await course(maths.id, level.id, { name: "Algèbre" })
      const draft = await publishedEssential({ course_id: algebra.id, status: "draft" })
      await exerciseWith({ essential_id: draft.id, title: "Fiche brouillon" }, 1)
      const sheet = await publishedEssential({ course_id: algebra.id })
      await exerciseWith({ essential_id: sheet.id, title: "Brouillon", status: "draft" }, 1)
      const wide = await exerciseWith({ essential_id: null, course_id: algebra.id, title: "Bilan de la leçon" }, 1)
      const second = await exerciseWith({ essential_id: sheet.id, title: "Équations" }, 1)
      await inCourse((await course(maths.id, level.id, { name: "Aaa", status: "draft" })).id, "Cours brouillon")
      expect(await daily()).toMatchObject({ exerciseTitle: "Équations", exercisePublicId: second.public_id })

      await update("exercises", second.id, { status: "draft" })
      expect(await daily()).toMatchObject({ state: "proposed", exercisePublicId: wide.public_id })
    }),
  )

  it(
    "deux requêtes ; ni les sessions d'un autre élève, ni une matière hors du tableau avant les autres",
    inRollback(async () => {
      const { classroom, level, fractions, cell, course, inCourse, daily, complete } = await setup()
      await done((await student(classroom.id)).id, fractions.id, 100, { started_at: at(addDays(TUESDAY, -1), 9) })
      expect((await daily()).exercisePublicId).toBe(fractions.public_id)

      await inCourse((await course((await create("materials", { name: "Anglais" })).id, level.id)).id, "Hello")
      await complete(fractions.id, at(TUESDAY, 9))
      const { result, statements } = await queriesOf(() => daily())
      expect(statements.length).toBeLessThanOrEqual(2)
      // [mathématiques, svt, anglais] : 292 % 3 = 1 ; Anglais, par son nom, serait passé devant.
      expect(result).toMatchObject({ state: "proposed", exercisePublicId: cell.public_id })
    }),
  )
})
