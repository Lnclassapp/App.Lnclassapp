import { db, jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { attempt, gap, recordMedal, session, update } from "../../../assessment/queries/support.ts"
import { exerciseWith } from "../../../assessment/repositories/support.ts"
import { clientFor } from "../../../support/index.ts"
import { assignTo, studentOf, teaching } from "./assigning-support.ts"

/** L'heure d'Abidjan (UTC). */
export const october = (day: number, hour = 10) => new Date(Date.UTC(2026, 9, day, hour))
export const DUE_ON = "2026-10-08"

/** Une classe, un devoir « La méiose » pour le 8 octobre : deux élèves en retard, un à l'heure, une qui ne l'a pas fait. */
export async function assignedClassroom() {
  const given = await teaching("3ème B")
  const { classroom } = given
  const exercise = await given.newExercise("La méiose", 2)
  const assignment = await assignTo(classroom, exercise, { assigned_at: october(2, 9), due_on: DUE_ON })
  const handIn = async (student: { id: number }, at: Date, score = 100, on: { id: number; assignable_id: number } = assignment) =>
    recordMedal(
      await session(student.id, on.assignable_id, {
        classroom_assignment_id: on.id,
        status: "completed",
        score_percent: score,
        started_at: at,
        completed_at: at,
      }),
    )
  const koffi = await studentOf(classroom, "Koffi", "Yao")
  await handIn(koffi, october(9), 60)
  await handIn(await studentOf(classroom, "Awa", "Bamba"), october(9), 90)
  const jean = await studentOf(classroom, "Jean", "Kouassi")
  await handIn(jean, october(8, 18))
  const zoe = await studentOf(classroom, "Zoé", "Pas-Encore")
  const client = await clientFor(given.teacher)
  const pathOf = (publicId = assignment.public_id, classroomId = classroom.public_id) =>
    `/api/classrooms/${classroomId}/assignments/${publicId}` as const
  return { ...given, exercise, assignment, handIn, koffi, jean, zoe, client, pathOf }
}
export type AssignedClassroom = Awaited<ReturnType<typeof assignedClassroom>>

const COPIES: [string, string, [score: number, answers: Record<number, boolean>][]][] = [
  [
    "Ali",
    "Progres",
    [
      [30, { 1: true, 2: false }],
      [90, { 1: false, 2: true }],
    ],
  ],
  [
    "Léa",
    "Stable",
    [
      [72, { 1: true }],
      [72, { 1: false }],
    ],
  ],
  [
    "Marc",
    "Baisse",
    [
      [90, { 1: true }],
      [40, { 1: false }],
    ],
  ],
  [
    "Fanta",
    "Fragile",
    [
      [60, { 1: true, 2: false }],
      [65, { 1: true, 2: true }],
    ],
  ],
  ["Inès", "Difficile", [[40, {}]]],
  ["Omar", "Difficile", [[30, {}]]],
]

/** Un devoir de trois questions que six élèves ont fait : 2 Or, 1 Argent, 3 Bronze. */
export async function withQuiz(given: AssignedClassroom) {
  const quizExercise = await given.newExercise("Quiz", 3)
  const quiz = await assignTo(given.classroom, quizExercise)
  const students = new Map<string, { id: number; copyId: number }>()
  for (const [rank, [first, last, copies]] of COPIES.entries()) {
    const student = await studentOf(given.classroom, first, last)
    for (const [index, [score, answers]] of copies.entries()) {
      const copy = await given.handIn(student, october(3 + index, 8 + rank), score, quiz)
      if (index === 0) students.set(first, { id: student.id, copyId: copy.id })
      for (const [position, correct] of Object.entries(answers))
        await attempt(copy, { questionId: quizExercise.questions[Number(position) - 1]?.id ?? 0, correct })
    }
  }
  return { ...given, quiz, quizExercise, students, quizPath: given.pathOf(quiz.public_id) }
}

/** Un autre exercice de la même fiche, deux élèves qui en ont la lacune : la remédiation à proposer. */
export async function withRemediation(pitfall = "Conclure « 0/0 = 0 ».") {
  const given = await withQuiz(await assignedClassroom())
  const essential = await create("essentials", {
    status: "published",
    course_id: given.course.id,
    position: 2,
    name: "Lever une forme indéterminée",
    sheet: jsonb({ pitfall }),
  })
  await update("exercises", given.quizExercise.id, { essential_id: essential.id })
  const remedial = await exerciseWith({ essential_id: essential.id, title: "S'entraîner aux formes 0/0" }, 2)
  const [first, second] = remedial.questions
  if (!first || !second) throw new Error("deux questions attendues")
  await update("questions", first.id, {
    content: "<p>Calculez la limite de (x² − 9)/(x − 3) quand x → 3.</p>",
    explanation: "Forme 0/0 : on factorise x² − 9.",
  })
  await update("questions", second.id, { explanation: "Quantité conjuguée." })
  await db().updateTable("answers").set({ content: "6" }).where("question_id", "=", first.id).where("position", "=", 1).execute()
  for (const name of ["Ali", "Léa"]) {
    const student = given.students.get(name)
    if (student) await gap(student.id, essential.id, { source_session_id: student.copyId })
  }
  return { ...given, remedial, remedialEssential: essential }
}
