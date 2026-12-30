// Les leçons fictives de reference/ : lesquelles sont encore telles que la préparation les a posées ?
import { isDeepStrictEqual } from "node:util"
import { db, sql } from "@lnclass/db"
import { readTables } from "./reference.ts"
import type { Row } from "./rules.ts"

export const SAMPLE_SLUGS = [
  "barycentre-et-lignes-de-niveaux",
  "masse-et-poids-d-un-corps",
  "thales",
  "la-cellule",
  "limites-de-fonctions",
  "la-respiration",
  "le-recit",
  "la-colonisation",
] as const

export type Sample = {
  readonly id: number
  readonly slug: string
  readonly status: string
  readonly levelId: number
  readonly materialId: number
  readonly seriesId: number | null
}

/**
 * Ce qui ne fait pas le contenu d'une leçon : publier, archiver ou dater une leçon fictive n'en fait pas une vraie, et la préparation tire
 * un nouvel identifiant public à chaque site. Toute autre colonne compte, y compris une colonne ajoutée demain : non vide, il faudra l'ajouter
 * à reference/ aussi, sinon plus aucune leçon fictive ne serait reconnue (un test le dit).
 */
const NOT_CONTENT = new Set(["status", "published_at", "archived_at", "created_at", "updated_at", "public_id"])
type ContentTable = "courses" | "essentials" | "subjects" | "exercises" | "questions" | "answers"
type Content = Record<ContentTable, Row[]>

/**
 * Une leçon rechargée garde son numéro et son slug, mais ses notions et ses exercices prennent de nouveaux numéros ; une leçon que
 * l'équipe a retouchée n'a plus le même texte. Les deux sortent de cette liste : on ne touche qu'à ce que la préparation a écrit.
 */
export async function untouchedSamples(): Promise<Sample[]> {
  const reference = referenceContents()
  const { rows } = await sql<Sample>`
    SELECT id::int AS id, slug, status, level_id::int AS "levelId", material_id::int AS "materialId", series_id::int AS "seriesId"
    FROM courses WHERE slug = ANY(${[...SAMPLE_SLUGS]}::text[]) ORDER BY id`.execute(db())
  const untouched: Sample[] = []
  for (const row of rows) if (isDeepStrictEqual(await storedContent(row.id), reference.get(row.slug))) untouched.push(row)
  return untouched
}

let memo: Map<string, Content> | null = null

function referenceContents(): Map<string, Content> {
  if (memo) return memo
  const tables = new Map(readTables().map(({ name, rows }) => [name, rows]))
  const pick = (table: ContentTable, belongs: (row: Row) => boolean): Row[] =>
    (tables.get(table) ?? []).filter(belongs).map((row) => contentOf(row))
  const contents = (tables.get("courses") ?? []).map((course): [string, Content] => {
    const ofCourse = (row: Row): boolean => row.course_id === course.id
    const exercises = new Set((tables.get("exercises") ?? []).filter(ofCourse).map(({ id }) => id))
    const questions = new Set((tables.get("questions") ?? []).filter((row) => exercises.has(row.exercise_id)).map(({ id }) => id))
    return [
      String(course.slug),
      {
        courses: [contentOf(course)],
        essentials: pick("essentials", ofCourse),
        subjects: pick("subjects", ofCourse),
        exercises: pick("exercises", ofCourse),
        questions: pick("questions", (row) => exercises.has(row.exercise_id)),
        answers: pick("answers", (row) => questions.has(row.question_id)),
      },
    ]
  })
  memo = new Map(contents)
  return memo
}

async function storedContent(courseId: number): Promise<Content> {
  const lessonExercises = sql`SELECT id FROM exercises WHERE course_id = ${courseId}`
  const lessonQuestions = sql`SELECT id FROM questions WHERE exercise_id IN (${lessonExercises})`
  const read = async (table: ContentTable, where: ReturnType<typeof sql>): Promise<Row[]> => {
    const { rows } = await sql<{ row: Row }>`SELECT to_jsonb(t) AS row FROM ${sql.table(table)} t WHERE ${where}`.execute(db())
    return rows.map(({ row }) => contentOf(row)).sort(byId)
  }
  return {
    courses: await read("courses", sql`id = ${courseId}`),
    essentials: await read("essentials", sql`course_id = ${courseId}`),
    subjects: await read("subjects", sql`course_id = ${courseId}`),
    exercises: await read("exercises", sql`course_id = ${courseId}`),
    questions: await read("questions", sql`exercise_id IN (${lessonExercises})`),
    answers: await read("answers", sql`question_id IN (${lessonQuestions})`),
  }
}

/** Une colonne vide est absente de la référence : elle l'est donc aussi ici. */
const contentOf = (row: Row): Row =>
  Object.fromEntries(Object.entries(row).filter(([name, value]) => value !== null && !NOT_CONTENT.has(name)))
const byId = (left: Row, right: Row): number => Number(left.id) - Number(right.id)
