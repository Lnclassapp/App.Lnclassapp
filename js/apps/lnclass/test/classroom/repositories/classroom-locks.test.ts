import { db, sql, transaction } from "@lnclass/db"
import { create, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { StudyRoomClosingRepository } from "#server/infrastructure/classroom/repositories/study-room-closing-repository.ts"
import { StudyRoomCopyRepository } from "#server/infrastructure/classroom/repositories/study-room-copy-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { at, type ClassroomRow, classroomRow, countOf, createStudent, createTeacher, later } from "./support.ts"

// Verrous (ADR-0041, 0098, 0153) : hors transaction de test, chaque écriture a sa connexion.
let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

/** Attend qu'une autre connexion de cette base soit arrêtée par un verrou ; lève après 5 s. */
async function untilBlocked(): Promise<void> {
  for (let attempt = 0; attempt < 250; attempt++) {
    const { rows } = await sql`
      SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'
    `.execute(db())
    if (rows.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error("aucune écriture n'attend le verrou")
}

/** `first` tient sa transaction ouverte jusqu'à ce que `second`, lancé pendant ce temps, attende le verrou. */
async function race<A, B>(first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const holding = transaction(async () => {
    const result = await first()
    started.resolve()
    await release.promise
    return result
  })
  holding.catch(started.reject)
  await started.promise
  const waiting = second()
  await untilBlocked().finally(release.resolve)
  return Promise.all([holding, waiting])
}

const classrooms = new ClassroomRepository()

/** L'arrivée d'un élève, comme JoinAsStudent : la classe est désignée sous verrou, puis l'effectif décide. */
const join = async (classroom: ClassroomRow, studentId: number) => {
  const locked = await classrooms.lockByPublicId({ publicId: classroom.public_id })
  if (locked?.isFull) return "full"
  await new MembershipRepository().addPrimary({ classroomId: classroom.id, studentId, via: "standard", at })
  return "joined"
}
const lowerCap = (classroom: ClassroomRow) => classrooms.updateSettings({ id: classroom.id, name: classroom.name, maxStudents: 2 })

const crowded = async () => {
  const classroom = await create("classrooms", { max_students: 3 })
  for (let index = 0; index < 2; index++) await createStudent(classroom)
  return { classroom, newcomer: await createStudent() }
}
const present = async (classroom: ClassroomRow) => (await classrooms.findByPublicId({ publicId: classroom.public_id }))?.activeStudentsCount

it("l'élève entre le premier : le plafond sous le nouvel effectif est refusé", async () => {
  const { classroom, newcomer } = await crowded()
  const [joined, cap] = await race(
    () => join(classroom, newcomer.id),
    () => transaction(() => lowerCap(classroom)),
  )
  expect(joined).toBe("joined")
  expect(cap).toEqual({ ok: false, code: "conflict", errors: { max_students: [{ code: "below_headcount", count: 3 }] } })
  expect([await present(classroom), (await classroomRow(classroom.id)).max_students]).toEqual([3, 3])
})

it("le plafond passe le premier : l'élève trouve la classe complète", async () => {
  const { classroom, newcomer } = await crowded()
  const [cap, joined] = await race(
    () => lowerCap(classroom),
    () => transaction(() => join(classroom, newcomer.id)),
  )
  expect(cap.ok).toBe(true)
  expect(joined).toBe("full")
  expect([await present(classroom), (await classroomRow(classroom.id)).max_students]).toEqual([2, 2])
})

it("l'écriture d'une copie attend la clôture de la séance, puis la voit close : rien n'est enregistré", async () => {
  const session = await create("study_room_sessions", { starts_at: at, ends_at: later(0, 1) })
  const student = await createStudent()
  await create("study_room_participations", { study_room_session_id: session.id, student_id: student.id })
  await create("study_room_subjects", { study_room_session_id: session.id, questions: '[{"key":"q1"}]' })
  const [closings, copies] = [new StudyRoomClosingRepository(), new StudyRoomCopyRepository()]
  const target = { sessionId: session.id, studentId: student.id }

  const [, written] = await race(
    () => closings.locked({ sessionId: session.id }, () => closings.close({ sessionId: session.id, at: later(0, 1) })),
    () =>
      copies.locked(target, async (state) => {
        if (state?.closed) return "expired"
        await copies.store({ ...target, revision: 1, answers: { q1: "trop tard" }, at })
        return "stored"
      }),
  )
  expect(written).toBe("expired")
  expect(await countOf("study_room_copies")).toBe(0)
})

it.each([
  ["une classe", (teacherId: number, { id }: ClassroomRow) => new TeachingRepository().withdraw({ teacherId, classroomId: id })],
  [
    "un établissement",
    (teacherId: number, { school_id }: ClassroomRow) => new TeachingRepository().withdrawAllInSchool({ teacherId, schoolId: school_id }),
  ],
])("retirer %s verrouille la déclaration avant d'effacer les jours de séance", async (_scope, withdraw) => {
  const classroom = await create("classrooms")
  const { id: teacherId } = await createTeacher(classroom)
  await new SessionDaysRepository().replace({ teacherId, classroomId: classroom.id, weekdays: [1], at })
  const days = () => db().selectFrom("classroom_session_days").select("weekday").where("teacher_id", "=", teacherId)

  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const holding = transaction(async () => {
    await db().selectFrom("teacher_classrooms").select("id").where("teacher_id", "=", teacherId).forUpdate().execute()
    started.resolve()
    await release.promise
  })
  await started.promise
  const withdrawal = withdraw(teacherId, classroom)
  await untilBlocked()
  // Le retrait attend la déclaration : aucun jour n'est encore verrouillé.
  const free = await transaction(() => days().forUpdate().skipLocked().execute()).finally(release.resolve)
  await Promise.all([holding, withdrawal])
  expect(free).toEqual([{ weekday: 1 }])
  expect(await days().execute()).toEqual([])
})
