import { create } from "@lnclass/db/testing"
import { type CourseRow, createEssential, joinClassroom, revisionSheet, schoolYear } from "../../../catalog/queries/support.ts"
import { signInAs } from "../../../support/index.ts"
import { type Raw, rawPractice } from "./practice-questions.ts"

export * from "./practice-questions.ts"

/** Une notion publiée et son entraînement. */
export const practiceNotion = (course: { id: number }, given: Raw[], attributes: { name?: string; status?: string } = {}) =>
  createEssential(course, { ...attributes, sheet: revisionSheet({ practice: rawPractice(...given) }) })

/** Un élève connecté, inscrit dans une classe du niveau de la leçon. */
export async function signInStudentFor(course: Pick<CourseRow, "level_id" | "series_id">, attributes: { created_at?: Date } = {}) {
  const student = await signInAs("student", attributes)
  const classroom = await create("classrooms", { level_id: course.level_id, series_id: course.series_id, school_year: schoolYear })
  await joinClassroom(classroom, student.user)
  return student
}
