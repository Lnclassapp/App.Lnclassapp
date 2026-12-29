import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import type { CopyModel, CopyQuestion } from "#contracts/assessment/exercise-sessions.ts"
import { exerciseWith, type Session, session } from "../../../assessment/queries/support.ts"
import { type Client, clientFor, type Reply } from "../../../support/index.ts"

export type Exercise = Awaited<ReturnType<typeof exerciseWith>>
type Answers = Record<string, unknown>

/** Une classe du niveau et de la série du cours, et un élève inscrit. */
export async function classroomOf(courseId: number) {
  const course = await db().selectFrom("courses").where("id", "=", courseId).selectAll().executeTakeFirstOrThrow()
  return create("classrooms", { level_id: course.level_id, series_id: course.series_id })
}
export async function pupilOf(classroomId: number) {
  const user = await create("users")
  await create("classroom_students", { classroom_id: classroomId, student_id: user.id, primary: true, joined_via: "standard" })
  return user
}
/** Un élève d'un autre niveau. */
export const pupilElsewhere = async () => pupilOf((await create("classrooms")).id)

/** Un exercice publié et un élève de son niveau, connecté, sa copie ouverte. */
export async function opened(attributes: Parameters<typeof exerciseWith>[0] = { title: "Méiose" }, questions = 2) {
  const exercise = await exerciseWith(attributes, questions)
  const classroom = await classroomOf(exercise.course_id)
  const student = await pupilOf(classroom.id)
  const client = await clientFor(student)
  /** À appeler une fois les questions écrites : la session fige leur nombre. */
  const start = (as: number = student.id, on: Pick<Exercise, "id"> = exercise) => session(as, on.id)
  return { exercise, classroom, student, client, start }
}

export const readCopy = async (client: Client, { public_id }: Pick<Session, "public_id">): Promise<CopyModel> =>
  (await client.get<CopyModel>(`/api/sessions/${public_id}`)).json
export function questionOf(copy: CopyModel, number: number): CopyQuestion {
  const question = copy.questions.find((row) => row.number === number)
  if (!question) throw new Error(`pas de question ${number}`)
  return question
}
type CopyReply = { redirect?: string; flash?: object; errors?: Record<string, string[]> }
export const send = (client: Client, on: Pick<Session, "public_id">, answers: unknown): Promise<Reply<CopyReply>> =>
  client.post<CopyReply>(`/api/sessions/${on.public_id}/copy`, { answers })
export const resultOf = ({ public_id }: Pick<Session, "public_id">) => ({
  status: 200,
  json: { redirect: `/sessions/${public_id}/result` },
})

type Question = { id: number; answers: readonly { id: number; content: string; correct: boolean }[] }
/** Les indices d'affichage de ces propositions. solution : l'ordre juste, que le mélange évite (étapes, paires). */
export function shown(on: Session, question: Question, ids: readonly number[], { solution = false } = {}): string[] {
  const all = question.answers.map(({ id }) => id)
  const shuffled = AnswerShuffle.for({ sessionId: on.id, questionId: question.id, ids: all, ...(solution && { avoid: all }) })
  return ids.map((id) => String(shuffled.indexOf(id)))
}
export const right = ({ answers }: Question): number[] => answers.filter(({ correct }) => correct).map(({ id }) => id)
export const wrong = ({ answers }: Question): number => answers.find(({ correct }) => !correct)?.id ?? 0
/** La réponse postée à une question à choix. */
export const pick = (on: Session, number: number, question: Question, ids: readonly number[]): Answers => ({
  [number]: { display_order: shown(on, question, ids) },
})

export const attempts = (on: Pick<Session, "id">) =>
  db()
    .selectFrom("question_attempts")
    .innerJoin("questions", "questions.id", "question_attempts.question_id")
    .where("exercise_session_id", "=", on.id)
    .orderBy("questions.position")
    .selectAll("question_attempts")
    .execute()
export const reload = ({ id }: Pick<Session, "id">) =>
  db().selectFrom("exercise_sessions").where("id", "=", id).selectAll().executeTakeFirstOrThrow()
