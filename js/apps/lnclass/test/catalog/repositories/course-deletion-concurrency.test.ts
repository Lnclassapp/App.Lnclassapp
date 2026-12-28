import { Assignable } from "@lnclass/domain/classroom/entities/assignable"
import { Assignment } from "@lnclass/domain/classroom/entities/assignment"
import { expect, test } from "vitest"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import {
  countOf,
  createClassroom,
  createCourse,
  createEssential,
  createSession,
  createStudent,
  exerciseOf,
  isThere,
  race,
  testDatabase,
} from "./support.ts"

// ADR-0136 §4.3-4.4 : commencer un exercice, ou l'envoyer à sa classe, pendant la suppression de la leçon attend sa fin puis échoue ;
// aucune trace orpheline. Hors transaction de test : chaque écriture a sa connexion.
testDatabase()
const repository = new CourseRepository()

async function lesson() {
  const course = await createCourse()
  return { course, exercise: await exerciseOf(await createEssential(course)) }
}
/** Rend la suppression à jouer : elle prend ses verrous puis supprime, sans valider. */
const deletionOf = (course: { id: number }) => async () => {
  const activity = await repository.lockForDeletion({ id: course.id })
  if (!activity?.isAny) await repository.delete({ id: course.id })
}

test("une séance commencée pendant la suppression attend, puis échoue sur l'exercice disparu", async () => {
  const { course, exercise } = await lesson()
  const student = await createStudent()
  const start = () => createSession(student, exercise).catch((error: { code?: string }) => error.code)

  expect((await race(deletionOf(course), start))[1]).toBe("23503")
  expect(await isThere("courses", course.id)).toBe(false)
  expect(await countOf("exercise_sessions")).toEqual([0])
})

test("un devoir envoyé pendant la suppression attend, puis est refusé : not_found", async () => {
  const { course, exercise } = await lesson()
  const classroom = await createClassroom()
  const assignment = new Assignment({
    id: 0,
    publicId: "",
    classroomId: classroom.id,
    assignable: new Assignable({ type: "Exercise", id: exercise.id, key: exercise.public_id }),
    status: "active",
    assignedById: (await createStudent({ role: "teacher" })).id,
    assignedAt: new Date(),
    archivedAt: null,
  })

  expect((await race(deletionOf(course), () => new AssignmentRepository().create({ assignment })))[1]).toMatchObject({ code: "not_found" })
  expect(await isThere("courses", course.id)).toBe(false)
  expect(await countOf("classroom_assignments")).toEqual([0])
})
