import { db } from "@lnclass/db"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import { Question } from "@lnclass/domain/assessment/entities/question"
import type { Figure } from "@lnclass/domain/catalog/entities/figure"
import { imagesOf, items, type SessionPlayImage, type SessionPlayItem, SessionPlayQuery } from "./session-play-query.ts"

export type ExerciseDetailAnswer = {
  id: number
  position: number
  content: string
  correct: boolean | null
  matchContent: string | null
}

/**
 * Sans reveal, explanation, correct, numericTolerance et matchContent valent null : leurs colonnes ne sont même pas sélectionnées.
 * La feuille de l'élève montre pourtant les étapes (ordering) et les deux colonnes (matching) : items est la colonne mélangée (étapes,
 * colonne de droite) sans ordre juste, prompts la colonne de gauche. points, unit et starter se montrent avant la réponse ; la grille
 * (criteria) seulement avec reveal (ADR-0115).
 */
export type ExerciseDetailQuestion = {
  id: number
  position: number
  content: string
  questionType: string
  kindName: ReturnType<typeof Question.kindNameFor>
  explanation: string | null
  answers: ExerciseDetailAnswer[]
  numericTolerance: number | null
  items: SessionPlayItem[]
  prompts: string[]
  image: SessionPlayImage | null
  points: number
  unit: string | null
  starter: string | null
  criteria: string[]
}

/** essential : null pour un exercice de toute la leçon ; figure : la figure de la leçon citée par l'exercice, null sinon. */
export type ExerciseDetailRow = {
  exercise: {
    id: number
    publicId: string
    title: string
    statement: string | null
    exerciseType: string
    status: string
    statementBlocks: unknown
  }
  essential: { slug: string; name: string } | null
  course: { slug: string; name: string; levelName: string; seriesName: string | null; materialName: string; materialCategory: string }
  questions: ExerciseDetailQuestion[]
  figure: Figure | null
}

type ElementRow = { id: number; content: string; matchContent: string | null }

const kindIs = (questionType: string, kinds: readonly string[]): boolean => kinds.includes(Question.kindNameFor(questionType) ?? "")
const SHUFFLED_KINDS = ["choice", "select"]
const ELEMENT_KINDS = ["ordering", "matching"]

export class ExerciseDetailQuery {
  /** → null : exercice inconnu. La lecture d'un brouillon est l'affaire de ReadPublishedPolicy, en amont. */
  async call({ publicId, reveal }: { publicId: string; reveal: boolean }): Promise<ExerciseDetailRow | null> {
    const row = await db()
      .selectFrom("exercises")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .leftJoin("series", "series.id", "courses.series_id")
      .leftJoin("essentials", "essentials.id", "exercises.essential_id")
      .where("exercises.public_id", "=", publicId)
      .select([
        "exercises.id",
        "exercises.public_id",
        "exercises.title",
        "exercises.statement",
        "exercises.exercise_type",
        "exercises.status",
        "exercises.statement_blocks",
        "essentials.slug as essential_slug",
        "essentials.name as essential_name",
        "courses.slug as course_slug",
        "courses.name as course_name",
        "levels.name as level_name",
        "series.name as series_name",
        "materials.name as material_name",
        "materials.category as material_category",
        "courses.figures",
        "exercises.figure_key",
      ])
      .executeTakeFirst()
    if (!row) return null

    return {
      exercise: {
        id: row.id,
        publicId: row.public_id,
        title: row.title,
        statement: row.statement,
        exerciseType: row.exercise_type,
        status: row.status,
        statementBlocks: row.statement_blocks,
      },
      essential: row.essential_slug !== null && row.essential_name !== null ? { slug: row.essential_slug, name: row.essential_name } : null,
      course: {
        slug: row.course_slug,
        name: row.course_name,
        levelName: row.level_name,
        seriesName: row.series_name,
        materialName: row.material_name,
        materialCategory: row.material_category,
      },
      questions: await questionsOf(row.id, reveal),
      figure: SessionPlayQuery.figureFor(row.figures, row.figure_key),
    }
  }
}

async function questionsOf(exerciseId: number, reveal: boolean): Promise<ExerciseDetailQuestion[]> {
  const rows = await db()
    .selectFrom("questions")
    .where("exercise_id", "=", exerciseId)
    .orderBy("position")
    .select(["id", "position", "content", "question_type as questionType", "points", "unit", "starter"])
    .$if(reveal, (query) => query.select(["explanation", "numeric_tolerance", "criteria"]))
    .execute()
  const shown = reveal ? rows : rows.filter((row) => kindIs(row.questionType, SHUFFLED_KINDS))
  const answers = await answersOf(
    shown.map((row) => row.id),
    reveal,
  )
  const elements = await elementsOf(rows.filter((row) => kindIs(row.questionType, ELEMENT_KINDS)).map((row) => row.id))
  const images = await imagesOf(rows.map((row) => row.id))
  return rows.map(({ explanation, numeric_tolerance, criteria, ...question }) => ({
    ...question,
    kindName: Question.kindNameFor(question.questionType),
    explanation: explanation ?? null,
    numericTolerance: numeric_tolerance ?? null,
    criteria: criteria ?? [],
    image: images.get(question.id) ?? null,
    answers: shuffleChoices(exerciseId, question.id, question.questionType, answers.get(question.id) ?? []),
    ...sheet(exerciseId, question.id, question.questionType, elements.get(question.id) ?? []),
  }))
}

/** Mélange de la feuille : la graine est l'exercice, jamais l'ordre de saisie, qui trahirait l'ordre juste (UDR-0138 §3.1). */
function shuffleChoices(exerciseId: number, questionId: number, questionType: string, answers: ExerciseDetailAnswer[]) {
  if (!kindIs(questionType, SHUFFLED_KINDS)) return answers

  const byId = new Map(answers.map((answer) => [answer.id, answer]))
  return AnswerShuffle.for({ sessionId: exerciseId, questionId, ids: [...byId.keys()] }).flatMap((id) => byId.get(id) ?? [])
}

/** Les questions à ordonner ou à relier, dans l'ordre des positions : une requête. { question_id => éléments } */
async function elementsOf(questionIds: number[]): Promise<Map<number, ElementRow[]>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id as questionId", "id", "content", "match_content as matchContent"])
    .execute()
  return Map.groupBy(rows, (row) => row.questionId)
}

function sheet(
  exerciseId: number,
  questionId: number,
  questionType: string,
  elements: ElementRow[],
): Pick<ExerciseDetailQuestion, "items" | "prompts"> {
  switch (Question.kindNameFor(questionType)) {
    case "ordering":
      return { prompts: [], items: items(exerciseId, questionId, elements, (row) => row.content) }
    case "matching":
      return { prompts: elements.map((row) => row.content), items: items(exerciseId, questionId, elements, (row) => row.matchContent) }
    default:
      return { prompts: [], items: [] }
  }
}

/** Une requête pour toutes les questions ; sans reveal, ni la correction ni le côté droit ne sont lus. */
async function answersOf(questionIds: number[], reveal: boolean): Promise<Map<number, ExerciseDetailAnswer[]>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .orderBy("question_id")
    .orderBy("position")
    .select(["question_id as questionId", "id", "position", "content"])
    .$if(reveal, (query) => query.select(["correct", "match_content"]))
    .execute()
  const byQuestion = Map.groupBy(rows, (row) => row.questionId)
  return new Map(
    [...byQuestion].map(([questionId, group]) => [
      questionId,
      group.map(({ id, position, content, correct, match_content }) => ({
        id,
        position,
        content,
        correct: correct ?? null,
        matchContent: match_content ?? null,
      })),
    ]),
  )
}
