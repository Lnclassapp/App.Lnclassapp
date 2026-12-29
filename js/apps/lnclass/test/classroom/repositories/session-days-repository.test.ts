import { db, sql, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { at, type ClassroomRow, createTeacher, later, type UserRow } from "./support.ts"

const repository = new SessionDaysRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type World = {
  classroom: ClassroomRow
  teacher: UserRow
  replace: (weekdays: number[], when?: Date) => Promise<boolean>
  days: () => Promise<readonly number[]>
}

const daysOf = async (teacher: { id: number }, classroom: { id: number }) =>
  (await repository.for({ teacherId: teacher.id, classroomId: classroom.id })).weekdays

const scenario = (run: (world: World) => Promise<void>) =>
  inRollback(async () => {
    const classroom = await create("classrooms")
    const teacher = await createTeacher(classroom)
    await run({
      classroom,
      teacher,
      replace: (weekdays, when = at) => repository.replace({ teacherId: teacher.id, classroomId: classroom.id, weekdays, at: when }),
      days: () => daysOf(teacher, classroom),
    })
  })

it(
  "sans ligne, les jours sont vides : non renseigné",
  scenario(async ({ teacher, classroom }) => {
    const sessionDays = await repository.for({ teacherId: teacher.id, classroomId: classroom.id })
    expect(sessionDays.weekdays).toEqual([])
    expect(sessionDays.isNone).toBe(true)
  }),
)

it(
  "remplace les jours, une ligne par jour, puis les relit triés",
  scenario(async ({ replace, days }) => {
    expect(await replace([4, 1, 4])).toBe(true)
    expect(await days()).toEqual([1, 4])
    const rows = await db().selectFrom("classroom_session_days").select("created_at").execute()
    expect(rows).toEqual([{ created_at: at }, { created_at: at }])
    await replace([2], later(1))
    expect(await days()).toEqual([2])
  }),
)

it(
  "tout décocher revient à non renseigné",
  scenario(async ({ replace, days }) => {
    await replace([1, 4])
    expect(await replace([])).toBe(true)
    expect(await days()).toEqual([])
  }),
)

it(
  "chaque enseignant a ses jours dans chaque classe ; remplacer ne touche qu'à ceux-là",
  scenario(async ({ teacher, classroom, replace, days }) => {
    const colleague = await createTeacher(classroom)
    const other = await create("classrooms", { school_id: classroom.school_id })
    await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: other.id })
    await repository.replace({ teacherId: colleague.id, classroomId: classroom.id, weekdays: [3], at })
    await repository.replace({ teacherId: teacher.id, classroomId: other.id, weekdays: [5], at })
    await replace([1])
    expect([await daysOf(colleague, classroom), await daysOf(teacher, other), await days()]).toEqual([[3], [5], [1]])
  }),
)

it(
  "un jour hors de 1..5 lève et ne remplace rien",
  scenario(async ({ replace, days }) => {
    await replace([1])
    await expect(replace([7])).rejects.toThrow(RangeError)
    await expect(replace([6])).rejects.toThrow(RangeError)
    expect(await days()).toEqual([1])
  }),
)

it(
  "un refus de la clé étrangère annule le remplacement des jours",
  scenario(async ({ replace, days }) => {
    await replace([1])
    await sql`
      CREATE FUNCTION refuse_day() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'classe retirée' USING ERRCODE = 'foreign_key_violation'; END $$
    `.execute(db())
    await sql`CREATE TRIGGER refuse_day BEFORE INSERT ON classroom_session_days FOR EACH ROW EXECUTE FUNCTION refuse_day()`.execute(db())
    expect(await replace([2])).toBe(false)
    expect(await days()).toEqual([1])
  }),
)

it(
  "B-021 : une classe que l'enseignant ne déclare plus rend false, sans abîmer la transaction de l'appelant",
  scenario(async ({ teacher, classroom, replace, days }) => {
    const undeclared = await create("classrooms", { school_id: classroom.school_id })
    await replace([2])
    await transaction(async () => {
      expect(await repository.replace({ teacherId: teacher.id, classroomId: undeclared.id, weekdays: [1], at })).toBe(false)
      expect(await daysOf(teacher, undeclared)).toEqual([])
    })
    expect(await days()).toEqual([2])
  }),
)

it(
  "un samedi déjà enregistré est ignoré à la lecture, puis disparaît au réenregistrement",
  scenario(async ({ teacher, classroom, replace, days }) => {
    for (const weekday of [2, 6]) await create("classroom_session_days", { teacher_id: teacher.id, classroom_id: classroom.id, weekday })
    expect(await days()).toEqual([2])
    expect(await replace([2, 4])).toBe(true)
    const rows = await db().selectFrom("classroom_session_days").select("weekday").orderBy("weekday").execute()
    expect(rows.map((row) => row.weekday)).toEqual([2, 4])
  }),
)

it(
  "le samedi pour seul jour : comme si aucun jour n'était renseigné",
  scenario(async ({ teacher, classroom }) => {
    await create("classroom_session_days", { teacher_id: teacher.id, classroom_id: classroom.id, weekday: 6 })
    const sessionDays = await repository.for({ teacherId: teacher.id, classroomId: classroom.id })
    expect([sessionDays.weekdays, sessionDays.isNone]).toEqual([[], true])
  }),
)
