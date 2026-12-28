import { db } from "@lnclass/db"
import { Question, type QuestionKindName } from "@lnclass/domain/assessment/entities/question"
import { Figure } from "@lnclass/domain/catalog/entities/figure"

/** blank : la case (0 à 5) à laquelle une réponse se rattache. */
export type AnswerKeyAnswerRow = { content: string; matchContent: string | null; correct: boolean; blank: number }
/** hint : l'indice de la question, null sans indice. */
export type AnswerKeyQuestionRow = {
  position: number
  content: string
  kindName: QuestionKindName | null
  points: number
  unit: string | null
  numericTolerance: number | null
  explanation: string | null
  answers: AnswerKeyAnswerRow[]
  hint: string | null
}
/** essentialName : null pour un exercice de toute la leçon. */
export type AnswerKeyExerciseRow = {
  publicId: string
  title: string
  essentialName: string | null
  statement: string | null
  statementBlocks: unknown
  figure: Figure | null
  questions: AnswerKeyQuestionRow[]
}

export class LessonAnswerKey {
  readonly courseSlug: string
  readonly courseName: string
  readonly status: string
  readonly exercises: AnswerKeyExerciseRow[]

  constructor(fields: { courseSlug: string; courseName: string; status: string; exercises: AnswerKeyExerciseRow[] }) {
    this.courseSlug = fields.courseSlug
    this.courseName = fields.courseName
    this.status = fields.status
    this.exercises = fields.exercises
  }

  /** Toutes questions confondues. */
  get questionsCount(): number {
    return this.exercises.reduce((sum, { questions }) => sum + questions.length, 0)
  }
}

/** Le corrigé d'une leçon pour l'équipe : tous les exercices non archivés, tous statuts, avec bonnes réponses et corrections. */
export class LessonAnswerKeyQuery {
  /** null : leçon inconnue. L'autorisation est l'affaire de ManageContentPolicy, en amont. */
  async call({ courseSlug }: { courseSlug: string }): Promise<LessonAnswerKey | null> {
    const course = await db()
      .selectFrom("courses")
      .where("slug", "=", courseSlug)
      .select(["id", "name", "status", "figures"])
      .$narrowType<{ figures: Record<string, unknown>[] }>()
      .executeTakeFirst()
    if (!course) return null
    const exercises = await this.exercises(course.id, course.figures)
    return new LessonAnswerKey({ courseSlug, courseName: course.name, status: course.status, exercises })
  }

  /** Les notions dans leur ordre, puis les exercices de toute la leçon, chacun par position. */
  private async exercises(courseId: number, figures: Record<string, unknown>[]): Promise<AnswerKeyExerciseRow[]> {
    const rows = await db()
      .selectFrom("exercises")
      .where("course_id", "=", courseId)
      .where("archived_at", "is", null)
      .where("status", "<>", "archived")
      .orderBy("position")
      .orderBy("id")
      .select(["id", "public_id", "title", "statement", "statement_blocks", "figure_key", "essential_id"])
      .execute()
    const essentials = await db()
      .selectFrom("essentials")
      .where("course_id", "=", courseId)
      .orderBy("position")
      .orderBy("id")
      .select(["id", "name"])
      .execute()
    const questions = await this.questionsByExercise(rows.map(({ id }) => id))
    const figureOf = new Map(figures.map((raw) => [raw.key, Figure.fromRaw(raw)]))
    const byEssential = Map.groupBy(rows, (row) => row.essential_id)
    return [...essentials, { id: null, name: null }].flatMap(({ id: essentialId, name }) =>
      (byEssential.get(essentialId) ?? []).map((row) => ({
        publicId: row.public_id,
        title: row.title,
        essentialName: name,
        statement: row.statement,
        statementBlocks: row.statement_blocks,
        figure: figureOf.get(row.figure_key) ?? null,
        questions: questions.get(row.id) ?? [],
      })),
    )
  }

  private async questionsByExercise(exerciseIds: number[]): Promise<Map<number, AnswerKeyQuestionRow[]>> {
    if (exerciseIds.length === 0) return new Map()
    const rows = await db().selectFrom("questions").where("exercise_id", "in", exerciseIds).orderBy("position").selectAll().execute()
    const answers = Map.groupBy(await this.answersOf(rows.map(({ id }) => id)), (answer) => answer.question_id)
    const questionRow = (row: (typeof rows)[number]): AnswerKeyQuestionRow => ({
      position: row.position,
      content: row.content,
      kindName: Question.kindNameFor(row.question_type),
      points: row.points,
      unit: row.unit,
      numericTolerance: row.numeric_tolerance,
      explanation: row.explanation,
      answers: (answers.get(row.id) ?? []).map(({ content, matchContent, correct, blank }) => ({ content, matchContent, correct, blank })),
      hint: row.hint,
    })
    return new Map([...Map.groupBy(rows, (row) => row.exercise_id)].map(([exerciseId, list]) => [exerciseId, list.map(questionRow)]))
  }

  private async answersOf(questionIds: number[]) {
    if (questionIds.length === 0) return []
    return db()
      .selectFrom("answers")
      .where("question_id", "in", questionIds)
      .orderBy("position")
      .select(["question_id", "content", "match_content as matchContent", "correct", "blank"])
      .execute()
  }
}
