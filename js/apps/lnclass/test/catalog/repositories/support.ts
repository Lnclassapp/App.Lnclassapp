import { join } from "node:path"
import { type DB, db, jsonb, sql } from "@lnclass/db"
import { create, nextNumber } from "@lnclass/db/testing"
import type {
  AnswerNode,
  CourseNode,
  EssentialNode,
  ExerciseNode,
  NotionNode,
  QuestionNode,
  SubjectNode,
} from "@lnclass/domain/catalog/ports/content-tree-writer-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import type { Selectable } from "kysely"
import { RAILS_ROOT } from "#server/infrastructure/catalog/repositories/rails-root.ts"
import { rows } from "../../crm/repositories/support.ts"
import { createCourse as anyCourse, createMaterial as anyMaterial } from "../queries/support.ts"

export { photo, questionImage } from "../../assessment/repositories/support.ts"
export { race, rows, testDatabase, testStorage, untilBlocked } from "../../crm/repositories/support.ts"
export {
  assign,
  countQueries,
  createClassroom,
  createEssential,
  createExercise,
  createLevel,
  createSeries,
  createSession,
  createStudent,
  createSubject,
  createTeacher,
  defined,
  exerciseOf,
  lessonWide,
  linkLevelSeries,
  seedReferential,
} from "../queries/support.ts"

type Id = { id: number }

// Le nom court par défaut (« M » et un rang) peut être celui de la matière que la fabrique d'un devoir envoyé crée à côté.
export const createMaterial: typeof anyMaterial = (name, given) => anyMaterial(name, { shortname: `X${nextNumber()}`, ...given })
export const createCourse: typeof anyCourse = async (given = {}) =>
  anyCourse({ ...given, material: given.material ?? (await createMaterial()) })

export const FIXTURES = join(RAILS_ROOT, "test/fixtures/files")
export const at = new Date("2026-09-25T10:00:00.000Z")
export const later = (days: number, hours = 0): Date => new Date(at.getTime() + (days * 24 + hours) * 3_600_000)

export const contentAuthor = () => create("users", { role: "team", team_role: "content" })

export const countOf = async (...tables: (keyof DB)[]): Promise<number[]> => {
  const counts: number[] = []
  for (const table of tables) counts.push((await rows(table)).length)
  return counts
}

export const row = async <T extends "courses" | "essentials" | "exercises" | "import_reports" | "classroom_assignments">(
  table: T,
  id: number,
): Promise<Selectable<DB[T]>> => {
  const { rows } = await sql<Selectable<DB[T]>>`SELECT * FROM ${sql.table(table)} WHERE id = ${id}`.execute(db())
  const [found] = rows
  if (!found) throw new Error(`${table} ${id} absent`)
  return found
}
export const isThere = async (table: keyof DB, id: number): Promise<boolean> =>
  (await sql`SELECT 1 FROM ${sql.table(table)} WHERE id = ${id}`.execute(db())).rows.length > 0

export const courseText = async (courseId: number): Promise<string | null | undefined> => {
  const query = db().selectFrom("action_text_rich_texts").select("body").where("name", "=", "content")
  return (await query.where("record_type", "=", "Orm::Course").where("record_id", "=", courseId).executeTakeFirst())?.body
}
export const writeCourseText = (course: Id, body: string) =>
  create("action_text_rich_texts", { record_type: "Orm::Course", record_id: course.id, name: "content", body })

export const answer = (session: Id, questionId: number) =>
  create("question_attempts", { exercise_session_id: session.id, question_id: questionId, correct: true })
export const badge = (student: Id, exercise: Id, session: Id) =>
  create("exercise_badges", { student_id: student.id, exercise_id: exercise.id, exercise_session_id: session.id })
export const readBy = (student: Id, essential: Id) => create("essential_reads", { student_id: student.id, essential_id: essential.id })
export const gap = (student: Id, essential: Id, source: Id) =>
  create("knowledge_gaps", { student_id: student.id, essential_id: essential.id, source_session_id: source.id, status: "pending" })
export const offlinePack = (student: Id, exercise: Id) =>
  create("offline_pack_deliveries", { student_id: student.id, exercise_id: exercise.id })
export const questionsOf = (exercise: Id) =>
  db().selectFrom("questions").selectAll().where("exercise_id", "=", exercise.id).orderBy("position").execute()

/** Les exercices d'une leçon, par position. */
export const exercisesIn = (courseId: number) =>
  db().selectFrom("exercises").selectAll().where("course_id", "=", courseId).orderBy("position").execute()
export const notionsIn = (courseId: number) =>
  db().selectFrom("essentials").selectAll().where("course_id", "=", courseId).orderBy("position").execute()
export const subjectsIn = (courseId: number) =>
  db().selectFrom("subjects").selectAll().where("course_id", "=", courseId).orderBy("position").execute()

/** Les nœuds d'un import : chaque champ a la valeur par défaut de son Data Ruby. */
export const answerNode = (position: number, content: string, given: Partial<AnswerNode> = {}): AnswerNode => ({
  position,
  content,
  correct: position === 1,
  matchContent: null,
  blank: 0,
  ...given,
})
export const questionNode = (content: string, given: Partial<QuestionNode> = {}): QuestionNode => ({
  position: 1,
  content,
  explanation: null,
  questionType: "true_false",
  answers: [answerNode(1, "Vrai"), answerNode(2, "Faux")],
  numericTolerance: null,
  imageDescription: null,
  points: 1,
  unit: null,
  starter: null,
  criteria: [],
  hint: null,
  ...given,
})
/** Deux questions vrai ou faux. */
export const exerciseNode = (title: string, given: Partial<ExerciseNode> = {}): ExerciseNode => ({
  publicId: newPublicId(),
  essentialId: null,
  title,
  statement: "Énoncé",
  exerciseType: "fixation",
  position: null,
  questions: [1, 2].map((position) => questionNode(`${title} Q${position}`, { position })),
  statementBlocks: null,
  figureKey: null,
  hint: null,
  ...given,
})
export const essentialNode = (slug: string, given: Partial<EssentialNode> = {}): EssentialNode => ({
  slug,
  courseId: null,
  name: `Fiche ${slug}`,
  subtitle: null,
  content: `<p>Fiche ${slug}</p>`,
  position: 1,
  exercises: [exerciseNode(`Quiz ${slug}`), exerciseNode(`Défi ${slug}`)],
  existingId: null,
  ...given,
})
export const notionNode = (name: string, position: number, given: Partial<NotionNode> = {}): NotionNode => ({
  slug: `notion-${nextNumber()}`,
  courseId: null,
  name,
  position,
  sheet: { remember: "v3" },
  exercises: [],
  ...given,
})
export const subjectNode = (title: string, given: Partial<SubjectNode> = {}): SubjectNode => ({
  courseId: null,
  position: 0,
  title,
  notions: "Thalès · proportionnalité",
  exercises: [exerciseNode(`${title} E1`), exerciseNode(`${title} E2`)],
  ...given,
})
export const courseNode = (
  slug: string | null,
  taxonomy: { levelId: number; materialId: number },
  given: Partial<CourseNode> = {},
): CourseNode => ({
  slug,
  name: `Cours ${slug}`,
  subtitle: null,
  content: null,
  seriesId: null,
  essentials: [],
  exercises: [],
  existingId: null,
  figures: [],
  sheetTheme: "blue",
  notions: [],
  subjects: [],
  ...taxonomy,
  ...given,
})

export const figure = (key: string, description = "d") => ({ key, kind: "geometry", description, params: {}, controls: [] })
/** Un rapport d'import ; files en jsonb. */
export const importReport = ({ files = [], ...given }: Record<string, unknown> = {}) =>
  create("import_reports", { kind: "schools", status: "queued", files: jsonb(files), ...given })
