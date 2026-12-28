import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import type { StudyRoomViewer } from "@lnclass/domain/classroom/entities/study-room-viewer"
import { afterAll, beforeAll, expect, it } from "vitest"
import { StudyRoomPurgeRepository } from "#server/infrastructure/classroom/repositories/study-room-purge-repository.ts"
import { StudyRoomResultsRepository } from "#server/infrastructure/classroom/repositories/study-room-results-repository.ts"
import { at, countOf, later } from "./support.ts"

const repository = new StudyRoomResultsRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const student = (userId: number): StudyRoomViewer => ({ userId, invitationId: null, student: true, grader: false })
const grader = (userId: number): StudyRoomViewer => ({ userId, invitationId: null, student: false, grader: true })

/** Une séance terminée : Awa et Bintou ont rendu, Chantal a rendu puis a été retirée. */
async function endedSession(endsAt = later(0, 2)) {
  const teacher = await create("users", { role: "teacher" })
  const { id: sessionId } = await create("study_room_sessions", { starts_at: at, ends_at: endsAt, organizer_id: teacher.id })
  await create("study_room_subjects", {
    study_room_session_id: sessionId,
    questions: '[{"key":"q1"},{"key":"q2"}]',
    corrections: '{"q1":{"text":"oui"}}',
  })
  const copyOf = async (first_name: string, removed_at: Date | null = null) => {
    const { id } = await create("users", { first_name })
    await create("study_room_participations", { study_room_session_id: sessionId, student_id: id, removed_at })
    await create("study_room_copies", { study_room_session_id: sessionId, student_id: id, answers: '{"q1":"x"}' })
    return id
  }
  const bintou = await copyOf("Bintou")
  const awa = await copyOf("Awa")
  return { teacher, sessionId, awa, bintou, removed: await copyOf("Chantal", at) }
}

const gradeRow = () => db().selectFrom("study_room_grades").selectAll().executeTakeFirstOrThrow()

it(
  "l'état dit la participation du lecteur, l'élève visé, le sujet et le corrigé",
  inRollback(async () => {
    const { teacher, sessionId, awa, bintou, removed } = await endedSession()
    expect(await repository.state({ sessionId: 0, viewer: student(awa) })).toBeNull()
    expect(await repository.state({ sessionId, viewer: student(awa), targetStudentId: bintou })).toMatchObject({
      participation: "enrolled",
      targetEnrolled: true,
      organizerId: teacher.id,
      subject: true,
      automatic: false,
      keyPublished: false,
      questionKeys: ["q1", "q2"],
    })
    expect(await repository.state({ sessionId, viewer: student(removed), targetStudentId: removed })).toMatchObject({
      participation: "removed",
      targetEnrolled: false,
    })
    expect(await repository.state({ sessionId, viewer: grader(teacher.id) })).toMatchObject({
      participation: "none",
      targetEnrolled: false,
    })
  }),
)

it(
  "publie le corrigé et rend les copies des présents par prénom ; les corrections seulement si demandées",
  inRollback(async () => {
    const { teacher, sessionId, awa, bintou } = await endedSession()
    await repository.publishKey({ sessionId, entries: { q1: "réponse" }, viewer: grader(teacher.id), at })
    const loaded = await repository.load({ sessionId, corrections: false })
    expect(loaded.copies.map((copy) => [copy.studentId, copy.answers])).toEqual([
      [awa, { q1: "x" }],
      [bintou, { q1: "x" }],
    ])
    expect(loaded).toMatchObject({ questions: [{ key: "q1" }, { key: "q2" }], corrections: {}, keyEntries: { q1: "réponse" } })
    expect((await repository.load({ sessionId, corrections: true })).corrections).toEqual({ q1: { text: "oui" } })
    expect((await repository.state({ sessionId, viewer: grader(teacher.id) }))?.keyPublished).toBe(true)
  }),
)

it(
  "note, puis change la seule appréciation : la note donnée reste ; redire la même chose n'écrit rien",
  inRollback(async () => {
    const { teacher, sessionId, awa } = await endedSession()
    const store = (mark: number | null, questionPoints: Record<string, number> | null, comment: string | null) =>
      repository.locked({ sessionId, viewer: grader(teacher.id) }, () =>
        repository.storeGrade({ sessionId, studentId: awa, mark, questionPoints, comment, viewer: grader(teacher.id) }),
      )
    await store(14.5, { q1: 8, q2: 6.5 }, null)
    await store(null, null, "Bien")
    const grade = { mark: 14.5, questionPoints: { q1: 8, q2: 6.5 }, comment: "Bien" }
    expect((await repository.load({ sessionId, corrections: false })).grades).toEqual(new Map([[awa, grade]]))

    await db().updateTable("study_room_grades").set({ updated_at: at }).execute()
    await store(14.5, { q2: 6.5, q1: 8 }, "Bien")
    expect(await gradeRow()).toMatchObject({ updated_at: at, graded_by_id: teacher.id, graded_by_invitation_id: null })
  }),
)

it(
  "la purge efface sujets, copies, corrigés et notes des séances terminées avant la date, et garde les séances",
  inRollback(async () => {
    const old = await endedSession(later(1))
    await endedSession(later(3))
    const viewer = grader(old.teacher.id)
    await repository.publishKey({ sessionId: old.sessionId, entries: {}, viewer, at })
    await repository.storeGrade({ ...old, studentId: old.awa, mark: 12, questionPoints: { q1: 12 }, comment: null, viewer })
    const purge = () => new StudyRoomPurgeRepository().purgeBefore({ cutoff: later(2) })
    expect(await purge()).toEqual({ grades: 1, answerKeys: 1, copies: 3, subjects: 1 })
    expect(await purge()).toEqual({ grades: 0, answerKeys: 0, copies: 0, subjects: 0 })
    expect([await countOf("study_room_sessions"), await countOf("study_room_copies")]).toEqual([2, 3])
  }),
)
