import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import pg from "pg"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  CatalogAssignmentTargetsQuery,
  stateKey,
  Target,
} from "#server/infrastructure/classroom/queries/catalog-assignment-targets-query.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(async () => {
  vi.useRealTimers()
  await database.drop()
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-16T12:00:00Z") })
})

async function setup() {
  const school = await create("schools")
  const teacher = await create("users", { role: "teacher" })
  const tle = await create("levels", { name: "Tle" })
  const d = await create("series", { name: "D" })
  const course = await create("courses", { level_id: tle.id, series_id: d.id, status: "published" })
  let position = 0
  const exercise = () => create("exercises", { course_id: course.id, status: "published", position: ++position })
  const [first, second] = [await exercise(), await exercise()]
  const classroom = (name: string, attributes: object = {}) =>
    create("classrooms", { school_id: school.id, level_id: tle.id, series_id: d.id, name, ...attributes })
  const declare = async (name: string, attributes: object = {}, teacherId = teacher.id) => {
    const row = await classroom(name, attributes)
    await create("teacher_classrooms", { teacher_id: teacherId, classroom_id: row.id })
    return row
  }
  const assign = (classroomId: number, exerciseId: number, attributes: object = {}) =>
    create("classroom_assignments", { classroom_id: classroomId, assignable_id: exerciseId, assignable_type: "Exercise", ...attributes })
  const tleD1 = await declare("Tle D 1")
  const targets = async (input: object = {}) => {
    const result = await new CatalogAssignmentTargetsQuery().call({
      teacherId: teacher.id,
      schoolId: school.id,
      courseSlug: course.slug,
      exercisePublicIds: [first.public_id, second.public_id],
      ...input,
    })
    if (!result) throw new Error("cours inconnu")
    return result
  }
  const names = async (input: object = {}) => (await targets(input)).classrooms.map((target) => target.name)
  return { school, teacher, tle, d, course, exercise, first, second, classroom, declare, assign, tleD1, targets, names }
}

describe("CatalogAssignmentTargetsQuery", () => {
  it(
    "RE-23 : un cours de Tle D n'offre que les classes de Tle D ; un cours de Tle sans série, toutes celles de Tle ; le libellé suit",
    inRollback(async () => {
      const { tle, declare, targets, names } = await setup()
      await declare("Tle C 1", { series_id: (await create("series", { name: "C" })).id })
      await declare("Tle A 1", { series_id: (await create("series", { name: "A" })).id })
      await declare("3ème 1", { level_id: (await create("levels", { name: "3ème" })).id, series_id: null })
      const noSeries = await create("courses", { level_id: tle.id, series_id: null })

      expect(await names()).toEqual(["Tle D 1"])
      expect((await targets()).scopeLabel).toBe("Tle D")
      expect(await names({ courseSlug: noSeries.slug })).toEqual(["Tle A 1", "Tle C 1", "Tle D 1"])
      expect((await targets({ courseSlug: noSeries.slug })).scopeLabel).toBe("Tle")
    }),
  )

  it(
    "seulement les classes déclarées par l'enseignant, actives, de l'année scolaire du jour donné",
    inRollback(async () => {
      const { classroom, declare, names } = await setup()
      await declare("Tle D 2", {}, (await create("users", { role: "teacher" })).id)
      await classroom("Tle D 3")
      await declare("Tle D 4", { status: "archived" })
      await declare("Tle D 5", { school_year: "2000-2001" })

      expect(await names()).toEqual(["Tle D 1"])
      expect(await names({ today: "2000-09-15" })).toEqual(["Tle D 5"])
    }),
  )

  it(
    "tri par nom naturel : « Tle D 2 » avant « Tle D 10 »",
    inRollback(async () => {
      const { declare, names } = await setup()
      await declare("Tle D 10")
      await declare("Tle D 2")
      expect(await names()).toEqual(["Tle D 1", "Tle D 2", "Tle D 10"])
    }),
  )

  it(
    "la modale des jours tant que l'enseignant n'a pas donné les siens ; ceux d'un collègue ne l'en dispensent pas",
    inRollback(async () => {
      const { teacher, declare, tleD1, targets } = await setup()
      const withDays = await declare("Tle D 2")
      for (const weekday of [4, 6, 1])
        await create("classroom_session_days", { teacher_id: teacher.id, classroom_id: withDays.id, weekday })
      const colleague = await create("teacher_classrooms", { classroom_id: tleD1.id })
      await create("classroom_session_days", { teacher_id: colleague.teacher_id, classroom_id: tleD1.id, weekday: 2 })

      const saturdayOnly = await declare("Tle D 3")
      await create("classroom_session_days", { teacher_id: teacher.id, classroom_id: saturdayOnly.id, weekday: 6 })

      expect((await targets()).classrooms).toEqual([
        new Target({ publicId: tleD1.public_id, name: "Tle D 1", needsSessionDays: true }),
        new Target({ publicId: withDays.public_id, name: "Tle D 2", needsSessionDays: false, weekdays: [1, 4] }),
        new Target({ publicId: saturdayOnly.public_id, name: "Tle D 3", needsSessionDays: true }),
      ])
    }),
  )

  it("la prochaine séance, strictement après le jour donné (lundi 16 novembre 2026) ; null sans jours", () => {
    const target = (weekdays: number[]) => new Target({ publicId: "c", name: "Tle D 1", needsSessionDays: false, weekdays })
    expect(target([1, 4]).nextSessionOn()).toBe("2026-11-19")
    expect(target([1]).nextSessionOn("2026-11-16")).toBe("2026-11-23")
    expect(target([]).nextSessionOn()).toBeNull()
  })

  it(
    "les états : l'assignation active de chaque exercice demandé dans chaque classe, avec son échéance ; rien d'autre",
    inRollback(async () => {
      const { classroom, exercise, declare, assign, first, second, tleD1, targets } = await setup()
      const tleD2 = await declare("Tle D 2")
      const active = await assign(tleD1.id, first.id, { due_on: "2026-11-05" })
      await assign(tleD1.id, second.id, { status: "archived", archived_at: new Date() })
      const undated = await assign(tleD2.id, second.id)
      await assign((await classroom("Tle D 3")).id, first.id)
      await assign(tleD1.id, (await exercise()).id)

      expect((await targets()).states).toEqual(
        new Map([
          [stateKey(tleD1.public_id, first.public_id), { assignmentPublicId: active.public_id, dueOn: "2026-11-05" }],
          [stateKey(tleD2.public_id, second.public_id), { assignmentPublicId: undated.public_id, dueOn: null }],
        ]),
      )
    }),
  )

  it(
    "aucune classe au bon niveau : aucune cible, aucun état, le libellé reste ; sans exercice demandé : les classes, sans état",
    inRollback(async () => {
      const { assign, first, tleD1, targets } = await setup()
      const { teacher_id: teacherId } = await create("teacher_classrooms")
      await assign(tleD1.id, first.id)

      expect(await targets({ teacherId })).toEqual({ scopeLabel: "Tle D", classrooms: [], states: new Map() })
      const none = await targets({ exercisePublicIds: [] })
      expect([none.classrooms.map((target) => target.name), none.states.size]).toEqual([["Tle D 1"], 0])
    }),
  )

  it(
    "ME-07 : seules les classes de l'établissement courant, homonymes comprises",
    inRollback(async () => {
      const { declare, tleD1, targets } = await setup()
      const other = await create("schools")
      const there = await declare("Tle D 1", { school_id: other.id })
      expect((await targets()).classrooms.map((target) => target.publicId)).toEqual([tleD1.public_id])
      expect((await targets({ schoolId: other.id })).classrooms.map((target) => target.publicId)).toEqual([there.public_id])
    }),
  )

  it(
    "un cours inconnu : null",
    inRollback(async () => {
      const input = { teacherId: 1, schoolId: 1, courseSlug: "inconnu", exercisePublicIds: [] }
      expect(await new CatalogAssignmentTargetsQuery().call(input)).toBeNull()
    }),
  )

  it(
    "deux requêtes au plus, et une classe par ligne, quel que soit le nombre d'exercices",
    inRollback(async () => {
      const { declare, exercise, assign, tleD1, targets } = await setup()
      await declare("Tle D 2")
      const exercises = [await exercise(), await exercise(), await exercise()]
      for (const row of exercises) await assign(tleD1.id, row.id)

      const query = vi.spyOn(pg.Client.prototype, "query")
      const result = await targets({ exercisePublicIds: exercises.map((row) => row.public_id) })
      const count = query.mock.calls.length
      query.mockRestore()

      expect([result.classrooms.length, result.states.size]).toEqual([2, 3])
      expect(count).toBe(2)
    }),
  )
})
