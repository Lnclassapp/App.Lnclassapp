import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { at, createStudent, createTeacher, later, type UserRow } from "./support.ts"

const repository = new MembershipRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const scenario = (run: (student: UserRow) => Promise<void>) => inRollback(async () => run(await createStudent()))

const add = (classroom: { id: number }, student: UserRow, when = at, via: "standard" | "link" = "standard") =>
  repository.addPrimary({ classroomId: classroom.id, studentId: student.id, via, at: when })

const rowsOf = (student: UserRow) =>
  db().selectFrom("classroom_students").selectAll().where("student_id", "=", student.id).orderBy("joined_at").execute()

const ALREADY = { ok: false, code: "conflict", errors: { base: ["already_member"] } }

it(
  "ajoute puis relit l'adhésion principale active, avec le statut de sa classe",
  scenario(async (student) => {
    const classroom = await create("classrooms")
    expect((await add(classroom, student)).ok).toBe(true)
    const membership = await repository.primaryFor({ studentId: student.id })
    expect(membership).toMatchObject({
      classroomId: classroom.id,
      studentId: student.id,
      primary: true,
      joinedAt: at,
      leftAt: null,
      joinedVia: "standard",
      removedAt: null,
    })
    expect(membership?.isClassroomActive).toBe(true)
  }),
)

it(
  "une seconde classe principale active donne conflict, sans casser la transaction",
  scenario(async (student) => {
    await add(await create("classrooms"), student)
    expect(await add(await create("classrooms"), student)).toEqual(ALREADY)
    expect(await rowsOf(student)).toHaveLength(1)
  }),
)

it(
  "quitter la classe principale pose left_at et libère la place",
  scenario(async (student) => {
    await add(await create("classrooms", { status: "archived" }), student)
    expect((await repository.primaryFor({ studentId: student.id }))?.isClassroomActive).toBe(false)
    expect(await repository.leavePrimary({ studentId: student.id, at })).toBe(true)
    expect(await repository.leavePrimary({ studentId: student.id, at })).toBe(false)
    expect(await repository.primaryFor({ studentId: student.id })).toBeNull()
    expect((await rowsOf(student))[0]?.left_at).toEqual(at)
    expect((await add(await create("classrooms"), student)).ok).toBe(true)
  }),
)

it(
  "leaveAll clôt toute adhésion ouverte de l'élève et garde les closes",
  scenario(async (student) => {
    await create("classroom_students", { student_id: student.id, primary: true, joined_at: later(-365), left_at: later(-1) })
    const current = await create("classrooms")
    await add(current, student)
    const other = await createStudent(current)
    await repository.leaveAll({ studentId: student.id, at })
    expect((await rowsOf(student)).map((row) => row.left_at)).toEqual([later(-1), at])
    expect((await rowsOf(other))[0]?.left_at).toBeNull()
  }),
)

it(
  "IL-14, IL-21 : retirer clôt l'adhésion et retient qui ; déjà parti ou jamais venu, rien ne change",
  scenario(async (student) => {
    const classroom = await create("classrooms")
    const [first, second] = [await createTeacher(classroom), await createTeacher()]
    await add(classroom, student)
    const remove = (by: UserRow, when: Date, who = student) =>
      repository.remove({ classroomId: classroom.id, studentId: who.id, removedById: by.id, at: when })

    expect(await remove(first, later(0, 1))).toBe(true)
    expect(await repository.primaryFor({ studentId: student.id })).toBeNull()
    expect(await repository.isRemovedFrom({ classroomId: classroom.id, studentId: student.id })).toBe(true)
    expect(await remove(second, later(0, 2))).toBe(false)
    expect(await remove(first, at, await createStudent())).toBe(false)
    expect(await rowsOf(student)).toMatchObject([{ left_at: later(0, 1), removed_at: later(0, 1), removed_by_id: first.id }])
  }),
)

it(
  "un élève parti sans avoir été retiré n'est pas « retiré »",
  scenario(async (student) => {
    const [left, never] = [await create("classrooms"), await create("classrooms")]
    await add(left, student)
    await repository.leavePrimary({ studentId: student.id, at })
    for (const { id } of [left, never]) expect(await repository.isRemovedFrom({ classroomId: id, studentId: student.id })).toBe(false)
  }),
)

it(
  "IL-16 : revenir dans la classe dont on a été retiré rouvre la même adhésion et lève le retrait",
  scenario(async (student) => {
    const classroom = await create("classrooms")
    await add(classroom, student)
    const teacher = await createTeacher()
    await repository.remove({ classroomId: classroom.id, studentId: student.id, removedById: teacher.id, at: later(0, 1) })

    expect((await add(classroom, student, later(1), "link")).ok).toBe(true)
    const rows = await rowsOf(student)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      classroom_id: classroom.id,
      primary: true,
      joined_at: later(1),
      left_at: null,
      removed_at: null,
      removed_by_id: null,
      joined_via: "link",
    })
    expect(await repository.isRemovedFrom({ classroomId: classroom.id, studentId: student.id })).toBe(false)
  }),
)

it(
  "IL-16 : le retour d'un élève laisse retiré le camarade retiré de la même classe",
  scenario(async (student) => {
    const classroom = await create("classrooms")
    const classmate = await createStudent()
    const teacher = await createTeacher()
    for (const pupil of [classmate, student]) {
      await add(classroom, pupil)
      await repository.remove({ classroomId: classroom.id, studentId: pupil.id, removedById: teacher.id, at: later(0, 1) })
    }
    const removed = await rowsOf(classmate)

    expect((await add(classroom, student, later(1), "link")).ok).toBe(true)
    expect(await rowsOf(classmate)).toEqual(removed)
    expect(removed).toMatchObject([{ left_at: later(0, 1), removed_at: later(0, 1), removed_by_id: teacher.id }])
    expect(await repository.isRemovedFrom({ classroomId: classroom.id, studentId: classmate.id })).toBe(true)
  }),
)

it(
  "ADR-0095 : revenir dans une classe quittée sans retrait rouvre la même adhésion, sans doublon",
  scenario(async (student) => {
    const [first, second] = [await create("classrooms"), await create("classrooms")]
    await add(first, student, at, "link")
    await repository.leavePrimary({ studentId: student.id, at: later(1) })
    await add(second, student, later(1))
    await repository.leavePrimary({ studentId: student.id, at: later(2) })

    expect((await add(first, student, later(2))).ok).toBe(true)
    expect((await rowsOf(student)).map((row) => [row.classroom_id, row.joined_at, row.left_at, row.joined_via])).toEqual([
      [second.id, later(1), later(2), "standard"],
      [first.id, later(2), null, "standard"],
    ])
  }),
)

it(
  "revenir alors qu'une autre classe est principale donne conflict et laisse le retrait",
  scenario(async (student) => {
    const classroom = await create("classrooms")
    const teacher = await createTeacher()
    await add(classroom, student)
    await repository.remove({ classroomId: classroom.id, studentId: student.id, removedById: teacher.id, at: later(0, 1) })
    await add(await create("classrooms"), student, later(0, 2))

    expect(await add(classroom, student, later(1), "link")).toEqual(ALREADY)
    expect(await repository.isRemovedFrom({ classroomId: classroom.id, studentId: student.id })).toBe(true)
  }),
)
