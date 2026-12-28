import { createHash } from "node:crypto"
import { db } from "@lnclass/db"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import { Question } from "@lnclass/domain/assessment/entities/question"
import { type Json, railsJson } from "@lnclass/rails-compat"
import { imagesOf, type SessionPlayCopy, SessionPlayQuery, SessionPlayQuestion } from "./session-play-query.ts"

/** Les clés gardent les noms de Rails : l'empreinte et le JavaScript de la feuille hors ligne les lisent. Décimaux en texte (« 2.0 »). */
export type OfflinePackAnswer = {
  position: number
  content: string
  match_content: string | null
  correct: boolean
  blank: number
}
export type OfflinePackQuestion = {
  id: number
  kind: string | null
  question_type: string
  content: string
  explanation: string | null
  points: string
  unit: string | null
  numeric_tolerance: string | null
  answers: OfflinePackAnswer[]
  display?: number[]
}
export type OfflinePack = {
  exerciseId: number
  exercisePublicId: string
  title: string
  digest: string
  questions: OfflinePackQuestion[]
}

type ExerciseRow = { id: number }
type QuestionRow = Awaited<ReturnType<typeof questionsOf>>[number]
type AnswerRow = Awaited<ReturnType<typeof answerRows>>[number]

const SHUFFLED_KINDS = ["choice", "select", "ordering", "matching"]
const ORDERED_KINDS = ["ordering", "matching"]

export class OfflinePackQuery {
  /** 16 hexadécimaux du SHA-256 du JSON canonique (clés triées à tous les niveaux) : l'empreinte de la version des questions. */
  static digest(questions: Json): string {
    return createHash("sha256").update(railsJson(questions)).digest("hex").slice(0, 16)
  }

  /**
   * Le mélange d'affichage a pour graine l'identifiant de l'exercice (la copie hors ligne n'a pas de session) : display, par question à
   * éléments mélangés, est la liste des rangs (indices dans answers) dans l'ordre où la feuille les montre ; aucun identifiant de
   * proposition n'en sort.
   */
  async call({ publicId }: { publicId: string }): Promise<OfflinePack | null> {
    const exercise = await db()
      .selectFrom("exercises")
      .where("public_id", "=", publicId)
      .select(["id", "public_id", "title"])
      .executeTakeFirst()
    if (!exercise) return null

    const rows = await questionsOf(exercise)
    const answers = await answersOf(rows)
    const questions = rows.map((question) => questionPayload(exercise, question, answers.get(question.id) ?? []))
    return {
      exerciseId: exercise.id,
      exercisePublicId: exercise.public_id,
      title: exercise.title,
      digest: OfflinePackQuery.digest(questions),
      questions,
    }
  }

  /**
   * La copie sans correction, au même format que la copie en ligne (les mêmes composants la lisent), sessionPublicId null.
   * Aucun identifiant de proposition n'y est mis : la feuille ne dit que l'indice d'affichage.
   */
  async sheet({ publicId }: { publicId: string }): Promise<SessionPlayCopy | null> {
    const exercise = await db()
      .selectFrom("exercises")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .where("exercises.public_id", "=", publicId)
      .select([
        "exercises.id",
        "exercises.public_id",
        "exercises.title",
        "exercises.statement",
        "exercises.statement_blocks",
        "exercises.figure_key",
        "courses.figures",
      ])
      .executeTakeFirst()
    if (!exercise) return null

    const rows = await questionsOf(exercise)
    const answers = await answersOf(rows)
    const images = await imagesOf(rows.map((question) => question.id))
    return {
      sessionPublicId: null,
      studentId: null,
      status: null,
      isCompleted: false,
      isStarted: false,
      exercisePublicId: exercise.public_id,
      exerciseTitle: exercise.title,
      statement: exercise.statement,
      questionCount: rows.length,
      questions: rows.map((question, index) => {
        const elements = answers.get(question.id) ?? []
        return new SessionPlayQuestion({
          answers: [],
          id: question.id,
          number: index + 1,
          content: question.content,
          questionType: question.question_type,
          image: images.get(question.id) ?? null,
          points: question.points,
          unit: question.unit,
          starter: question.starter,
          blanks: Math.max(0, ...elements.map((answer) => answer.blank)) + 1,
          ...sheetItems(exercise, question, elements),
        })
      }),
      statementBlocks: exercise.statement_blocks,
      figure: SessionPlayQuery.figureFor(exercise.figures, exercise.figure_key),
      hintedQuestionIds: [],
    }
  }
}

const questionsOf = (exercise: ExerciseRow) =>
  db()
    .selectFrom("questions")
    .where("exercise_id", "=", exercise.id)
    .orderBy("position")
    .orderBy("id")
    .select(["id", "position", "content", "explanation", "question_type", "points", "unit", "numeric_tolerance", "starter"])
    .execute()

const answerRows = (questionIds: number[]) =>
  db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id", "id", "position", "content", "match_content", "correct", "blank"])
    .execute()

async function answersOf(rows: QuestionRow[]): Promise<Map<number, AnswerRow[]>> {
  const answers = rows.length === 0 ? [] : await answerRows(rows.map((question) => question.id))
  return Map.groupBy(answers, (answer) => answer.question_id)
}

function questionPayload(exercise: ExerciseRow, question: QuestionRow, answers: AnswerRow[]): OfflinePackQuestion {
  const kind = Question.kindNameFor(question.question_type)
  return {
    id: question.id,
    kind,
    question_type: question.question_type,
    content: question.content,
    explanation: question.explanation,
    points: decimalText(question.points),
    unit: question.unit,
    numeric_tolerance: question.numeric_tolerance === null ? null : decimalText(question.numeric_tolerance),
    answers: answers.map(({ position, content, match_content, correct, blank }) => ({ position, content, match_content, correct, blank })),
    ...(kind && SHUFFLED_KINDS.includes(kind) ? { display: displayRanks(exercise, question, answers) } : {}),
  }
}

/** BigDecimal#to_s("F") : toujours une décimale (« 2.0 »). Quatre décimales au plus en base : jamais d'exposant. */
const decimalText = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value))

/**
 * Le mélange se tire sur les identifiants (même graine que la feuille), mais le paquet ne dit que des rangs : le rang d'une proposition
 * est sa place dans answers (ordre position, id). Le serveur retrouve l'identifiant avec le même ordre.
 */
function displayRanks(exercise: ExerciseRow, question: QuestionRow, answers: AnswerRow[]): number[] {
  const ids = answers.map((answer) => answer.id)
  return shuffled(exercise, question, answers).map((answer) => ids.indexOf(answer.id))
}

function shuffled(exercise: ExerciseRow, question: QuestionRow, answers: AnswerRow[]): AnswerRow[] {
  const ids = answers.map((answer) => answer.id)
  const byId = new Map(answers.map((answer) => [answer.id, answer]))
  const avoid = ORDERED_KINDS.includes(Question.kindNameFor(question.question_type) ?? "") ? ids : null
  return AnswerShuffle.for({ sessionId: exercise.id, questionId: question.id, ids, avoid }).flatMap((id) => byId.get(id) ?? [])
}

function sheetItems(
  exercise: ExerciseRow,
  question: QuestionRow,
  answers: AnswerRow[],
): Partial<Pick<SessionPlayQuestion, "answers" | "items" | "prompts">> {
  switch (Question.kindNameFor(question.question_type)) {
    case "choice":
    case "select":
      return { answers: shuffled(exercise, question, answers).map(({ content, blank }, index) => ({ id: null, content, index, blank })) }
    case "ordering":
      return { items: shuffled(exercise, question, answers).map(({ content }, index) => ({ index, content })) }
    case "matching":
      return {
        prompts: answers.map((answer) => answer.content),
        items: shuffled(exercise, question, answers).map(({ match_content }, index) => ({ index, content: match_content })),
      }
    default:
      return {}
  }
}
