import type {
  ClassroomAssignmentsTable,
  DB,
  ExerciseBadgesTable,
  ExerciseSessionsTable,
  KnowledgeGapsTable,
  QuestionsTable,
} from "@lnclass/db"
import { db } from "@lnclass/db"
import { create, useTestDatabase } from "@lnclass/db/testing"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import type { Insertable, Selectable, Updateable } from "kysely"
import pg from "pg"
import { afterAll, beforeAll, vi } from "vitest"
import { exerciseWith, publishedEssential } from "../repositories/support.ts"

export { exerciseWith, publishedEssential }

export const MINUTE = 60_000
export const DAY = 24 * 60 * MINUTE

/** La base vide du fichier de test. */
export function database(): void {
  let base: Awaited<ReturnType<typeof useTestDatabase>>
  beforeAll(async () => {
    base = await useTestDatabase()
  })
  afterAll(async () => {
    vi.useRealTimers()
    await base.drop()
  })
}

/** Les requêtes SQL que le travail envoie à la base, dans l'ordre, avec leur résultat. */
export async function queriesOf<T>(work: () => Promise<T>): Promise<{ result: T; statements: string[] }> {
  const spy = vi.spyOn(pg.Client.prototype, "query")
  try {
    const result = await work()
    const statements = spy.mock.calls
      .map((call: unknown[]) => String(call[0]))
      .filter((sql) => !/^(begin|commit|rollback|savepoint)/i.test(sql))
    return { result, statements }
  } finally {
    spy.mockRestore()
  }
}

export const update = async <T extends keyof DB & string>(table: T, id: number, values: Updateable<DB[T]>): Promise<void> => {
  await db()
    .updateTable(table as "exercises")
    .set(values as never)
    .where("id", "=", id)
    .executeTakeFirstOrThrow()
}

/** Un élève, inscrit dans la classe donnée comme classe principale. */
export async function student(classroomId: number | null = null, attributes: { first_name?: string; last_name?: string } = {}) {
  const user = await create("users", attributes)
  if (classroomId !== null) await join(classroomId, user.id, { primary: true })
  return user
}

export const join = (classroomId: number, studentId: number, attributes: { primary?: boolean; left_at?: Date } = {}) =>
  create("classroom_students", { classroom_id: classroomId, student_id: studentId, primary: false, joined_via: "standard", ...attributes })

export const leave = async (studentId: number, at: Date | null = new Date()): Promise<void> => {
  await db().updateTable("classroom_students").set({ left_at: at }).where("student_id", "=", studentId).execute()
}

export const assignment = (classroomId: number, exerciseId: number, attributes: Partial<Insertable<ClassroomAssignmentsTable>> = {}) =>
  create("classroom_assignments", {
    classroom_id: classroomId,
    assignable_id: exerciseId,
    assigned_at: new Date(),
    archived_at: attributes.status === "archived" ? new Date() : null,
    ...attributes,
  })

type SessionInput = Partial<Insertable<ExerciseSessionsTable>>
export type Session = Selectable<ExerciseSessionsTable>

/** Une session terminée porte son score ; une lacune en fait une session de remédiation (ADR-0043). */
export async function session(studentId: number, exerciseId: number, attributes: SessionInput = {}): Promise<Session> {
  const { count } = await db()
    .selectFrom("questions")
    .where("exercise_id", "=", exerciseId)
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow()
  const completed = attributes.status === "completed"
  const score = attributes.score_percent ?? (completed ? 100 : null)
  return create("exercise_sessions", {
    student_id: studentId,
    exercise_id: exerciseId,
    question_count: count,
    started_at: new Date(),
    kind: attributes.knowledge_gap_id ? "remediation" : "standard",
    answered_count: completed ? count : 0,
    progress_percent: completed ? 100 : 0,
    correct_count: completed ? Math.round((count * (score ?? 0)) / 100) : 0,
    completed_at: completed ? new Date() : null,
    ...attributes,
    score_percent: score,
  })
}

export const done = (studentId: number, exerciseId: number, score: number, attributes: SessionInput = {}): Promise<Session> =>
  session(studentId, exerciseId, { status: "completed", score_percent: score, ...attributes })

/** La réponse à une question à choix (la première de l'exercice par défaut) : la bonne proposition, ou la première fausse. */
export async function attempt(on: Session, options: { questionId?: number; correct?: boolean } = {}) {
  const { correct = true } = options
  const question = db().selectFrom("questions").where("exercise_id", "=", on.exercise_id).orderBy("position").select("id")
  const questionId = options.questionId ?? (await question.executeTakeFirstOrThrow()).id
  const { id } = await db()
    .selectFrom("answers")
    .where("question_id", "=", questionId)
    .where("correct", "=", correct)
    .orderBy("position")
    .select("id")
    .executeTakeFirstOrThrow()
  return create("question_attempts", { exercise_session_id: on.id, question_id: questionId, correct, selected_answer_ids: [id] })
}

/** Une copie traitée : terminée, avec une réponse. */
export async function treated(studentId: number, exerciseId: number, score: number, attributes: SessionInput = {}): Promise<Session> {
  const copy = await done(studentId, exerciseId, score, attributes)
  await attempt(copy)
  return copy
}

export const badge = (on: Session, level: string, attributes: Partial<Insertable<ExerciseBadgesTable>> = {}) =>
  create("exercise_badges", { student_id: on.student_id, exercise_id: on.exercise_id, exercise_session_id: on.id, level, ...attributes })

/** La médaille que la clôture écrit : le palier du score, gardé seulement s'il dépasse celui que l'élève détient (ADR-0033). */
export async function recordMedal(on: Session): Promise<Session> {
  const level = Grading.badgeFor(on.score_percent ?? 0)
  const held = await db()
    .selectFrom("exercise_badges")
    .where("student_id", "=", on.student_id)
    .where("exercise_id", "=", on.exercise_id)
    .selectAll()
    .executeTakeFirst()
  const current = Grading.BADGE_ORDER.find((name) => name === held?.level) ?? null
  if (!Grading.isUpgrade(current, level)) return on

  if (held) await update("exercise_badges", held.id, { level, exercise_session_id: on.id })
  else await badge(on, level)
  return on
}

/** La lacune d'un élève sur une fiche, ouverte par la session donnée, sinon par une copie à 40 % d'un autre exercice de la fiche. */
export async function gap(studentId: number, essentialId: number, attributes: Partial<Insertable<KnowledgeGapsTable>> = {}) {
  const source = attributes.source_session_id ?? (await done(studentId, (await exerciseWith({ essential_id: essentialId })).id, 40)).id
  return create("knowledge_gaps", {
    student_id: studentId,
    essential_id: essentialId,
    status: "pending",
    resolved_at: (attributes.status ?? "pending") === "pending" ? null : new Date(),
    ...attributes,
    source_session_id: source,
  })
}

type AnswerInput = string | { content: string; match?: string; correct?: boolean; blank?: number }

/** Une question d'un autre type (ADR-0091), à la suite ; ses réponses sont toutes justes, sauf correct: false. */
export async function kindQuestion(
  exerciseId: number,
  questionType: string,
  answers: AnswerInput[],
  attributes: Partial<Insertable<QuestionsTable>> = {},
) {
  const { last } = await db()
    .selectFrom("questions")
    .where("exercise_id", "=", exerciseId)
    .select((eb) => eb.fn.max("position").as("last"))
    .executeTakeFirstOrThrow()
  const question = await create("questions", {
    exercise_id: exerciseId,
    position: (last ?? 0) + 1,
    question_type: questionType,
    ...attributes,
  })
  const rows = []
  for (const [index, answer] of answers.entries()) {
    const { content, match = null, correct = true, blank = 0 } = typeof answer === "string" ? { content: answer } : answer
    rows.push(await create("answers", { question_id: question.id, position: index + 1, content, match_content: match, correct, blank }))
  }
  return { ...question, answers: rows, ids: rows.map((row) => row.id) }
}

export const pairs = (...sides: [left: string, right: string][]): AnswerInput[] => sides.map(([content, match]) => ({ content, match }))

/** Ce que l'élève a répondu à une question : des propositions, un texte ou rien. */
export const respond = (on: Session, questionId: number, attributes: Partial<Insertable<DB["question_attempts"]>>) =>
  create("question_attempts", {
    exercise_session_id: on.id,
    question_id: questionId,
    correct: false,
    selected_answer_ids: [],
    ...attributes,
  })

export const image = (questionId: number, alt: string | null = null) =>
  create("question_images", { question_id: questionId, alt, content_type: "image/png", byte_size: 120, width: 64, height: 48 })

export const deliverPack = (studentId: number, exerciseId: number, at: Date) =>
  create("offline_pack_deliveries", { student_id: studentId, exercise_id: exerciseId, first_delivered_at: at, last_delivered_at: at })
