import { db, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import type { SignupSource } from "@lnclass/domain/classroom/entities/signup-source"
import { afterAll, beforeAll, expect, it } from "vitest"
import { SignupAttributionRepository } from "#server/infrastructure/classroom/repositories/signup-attribution-repository.ts"
import { at, type ClassroomRow, createStudent, later, type UserRow } from "./support.ts"

const repository = new SignupAttributionRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type Changes = { classroomId?: number; inviterId?: number; at?: Date }
type World = {
  classroom: ClassroomRow
  student: UserRow
  record: (source: string, changes?: Changes) => ReturnType<typeof repository.record>
}

const scenario = (run: (world: World) => Promise<void>) =>
  inRollback(async () => {
    const classroom = await create("classrooms")
    const student = await createStudent(classroom)
    const base = { studentId: student.id, classroomId: classroom.id, inviterId: null, at }
    await run({
      classroom,
      student,
      record: (source, changes = {}) => repository.record({ ...base, source: source as SignupSource, ...changes }),
    })
  })

const rows = () => db().selectFrom("signup_attributions").select(["source", "classroom_id", "inviter_id"]).execute()

it(
  "écrit la source d'un élève ; une seconde écriture ne change pas la première ligne",
  scenario(async ({ classroom, record }) => {
    const expected = [{ source: "qr", classroom_id: classroom.id, inviter_id: null }]
    expect((await record("qr")).ok).toBe(true)
    expect(await rows()).toEqual(expected)
    expect((await record("cold", { classroomId: (await create("classrooms")).id, at: later(1) })).ok).toBe(true)
    expect(await rows()).toEqual(expected)
  }),
)

it(
  "l'invitant est gardé pour l'invitation d'un élève ; s'il est supprimé, la source reste",
  scenario(async ({ record }) => {
    const inviter = await createStudent()
    await record("student_invite", { inviterId: inviter.id })
    expect(await rows()).toMatchObject([{ source: "student_invite", inviter_id: inviter.id }])
    await db().deleteFrom("users").where("id", "=", inviter.id).execute()
    expect(await rows()).toMatchObject([{ source: "student_invite", inviter_id: null }])
  }),
)

it(
  "la base refuse un invitant hors invitation d'élève, une auto-invitation et une source inconnue",
  scenario(async ({ student, record }) => {
    const inviter = await createStudent()
    for (const [source, inviterId] of [
      ["qr", inviter.id],
      ["student_invite", student.id],
      ["magic", undefined],
    ] as const) {
      const write = transaction(() => record(source, inviterId === undefined ? {} : { inviterId }), { requiresNew: true })
      await expect(write).rejects.toMatchObject({ code: "23514" })
    }
  }),
)
