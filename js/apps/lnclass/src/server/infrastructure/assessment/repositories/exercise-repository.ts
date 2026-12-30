import type { AnswersTable, QuestionImagesTable, QuestionsTable } from "@lnclass/db"
import { db, jsonb } from "@lnclass/db"
import { Answer, type AnswerFields } from "@lnclass/domain/assessment/entities/answer"
import { Exercise, type ExerciseFields, type ExerciseType } from "@lnclass/domain/assessment/entities/exercise"
import { Question, type QuestionFields } from "@lnclass/domain/assessment/entities/question"
import { isBlank, squish, strip } from "@lnclass/domain/assessment/entities/text"
import {
  EssentialOutsideCourse,
  type ExerciseRepositoryPort,
  ImageUnavailable,
} from "@lnclass/domain/assessment/ports/exercise-repository-port"
import { ContentImage } from "@lnclass/domain/shared/content-image"
import type { ContentStatus } from "@lnclass/domain/shared/content-status"
import { NaturalKey } from "@lnclass/domain/shared/natural-key"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { type Selectable, sql } from "kysely"
import { log } from "#server/http/log.ts"
import { destroyQuestionImage } from "./question-image-store.ts"

// Avant l'enregistrement, ni id, ni public_id, ni position : la base et le dépôt les donnent. Une entité déjà enregistrée convient aussi.
type Position = { readonly position?: number | null }
export type NewAnswer = Omit<AnswerFields, "id" | "position"> & Position
export type NewQuestion = Omit<QuestionFields, "id" | "position" | "answers"> & Position & { readonly answers: readonly NewAnswer[] }
export type NewExercise = Readonly<Omit<ExerciseFields, "id" | "publicId" | "courseId" | "status" | "questions">> & {
  readonly publicId?: string
  readonly courseId?: number | null
  readonly status?: ContentStatus
  readonly questions?: readonly NewQuestion[]
}

export class ExerciseRepository implements ExerciseRepositoryPort {
  async findByPublicId({ publicId }: { publicId: string }): Promise<Exercise | null> {
    const [exercise] = await hydrate(await exerciseRows().where("exercises.public_id", "=", publicId).execute())
    return exercise ?? null
  }

  async find({ id }: { id: number }): Promise<Exercise | null> {
    const [exercise] = await hydrate(await exerciseRows().where("exercises.id", "=", id).execute())
    return exercise ?? null
  }

  async forCourse({ courseId }: { courseId: number }): Promise<Exercise[]> {
    return hydrate(
      await exerciseRows()
        .where("exercises.course_id", "=", courseId)
        .orderBy(sql`essentials.position NULLS LAST, essentials.id NULLS LAST, exercises.position`)
        .execute(),
    )
  }

  /** Appelé dans la transaction du use case : l'exercice, ses questions et leurs propositions. */
  async create({ exercise }: { exercise: NewExercise }): Promise<Exercise> {
    const courseId = await courseOf(exercise)
    const now = new Date()
    const record = await db()
      .insertInto("exercises")
      .values({
        ...editableAttributes(exercise),
        public_id: exercise.publicId ?? newPublicId(),
        course_id: courseId,
        essential_id: exercise.essentialId ?? null,
        author_id: refusedIfNull(exercise.authorId ?? null),
        position: exercise.position ?? (await nextCoursePosition(courseId)),
        status: exercise.status ?? "draft",
        statement_blocks: exercise.statementBlocks?.length ? jsonb(exercise.statementBlocks) : null,
        created_at: now,
        updated_at: now,
      })
      .returning(["id"])
      .executeTakeFirstOrThrow()
    await writeQuestions(record.id, exercise.questions ?? [])
    return this.#reread(record.id)
  }

  /** replaceQuestions : interdit par le use case dès qu'une session existe (ADR-0036). */
  async update({
    exercise,
    replaceQuestions,
  }: {
    exercise: NewExercise & { readonly id: number }
    replaceQuestions: boolean
  }): Promise<Exercise> {
    const id = exercise.id
    const current = await db()
      .selectFrom("exercises")
      .select(["title", "statement", "exercise_type"])
      .where("id", "=", id)
      .executeTakeFirst()
    if (!current) throw new Error(`exercice ${id} introuvable`)

    const attributes = editableAttributes(exercise)
    // Comme Rails : un exercice inchangé garde son updated_at.
    const changed =
      current.title !== attributes.title || current.statement !== attributes.statement || current.exercise_type !== attributes.exercise_type
    if (changed) {
      await db()
        .updateTable("exercises")
        .set({ ...attributes, updated_at: new Date() })
        .where("id", "=", id)
        .execute()
    }
    if (replaceQuestions) await replaceAllQuestions(id, exercise.questions ?? [])
    return this.#reread(id)
  }

  async lock({ id }: { id: number }): Promise<true> {
    await db().selectFrom("exercises").select("id").where("id", "=", id).forUpdate().executeTakeFirstOrThrow()
    return true
  }

  /**
   * Appelé dans la transaction du use case, après lock. Chaque écriture est bornée à l'exercice : une question d'un autre exercice,
   * ou une proposition d'une autre question, ne bouge pas. Aucune ligne n'est créée ni retirée.
   */
  async correctText({ exercise }: { exercise: Exercise }): Promise<true> {
    const { title, statement, hint } = exercise
    const now = new Date()
    await db()
      .updateTable("exercises")
      .set({ title: refusedIfNull(title), statement, hint, updated_at: now })
      .where("id", "=", exercise.id)
      .execute()
    for (const question of exercise.questions) {
      await db()
        .updateTable("questions")
        .set({ content: question.content, explanation: question.explanation, hint: question.hint, updated_at: now })
        .where("id", "=", question.id)
        .where("exercise_id", "=", exercise.id)
        .execute()
      for (const answer of question.answers) {
        await db()
          .updateTable("answers")
          .set({ content: answer.content, match_content: answer.matchContent, correct: refusedIfNull(answer.correct), updated_at: now })
          .where("id", "=", answer.id)
          .where("question_id", "in", (eb) =>
            eb.selectFrom("questions").select("id").where("id", "=", question.id).where("exercise_id", "=", exercise.id),
          )
          .execute()
      }
    }
    return true
  }

  /** La première publication pose published_at ; l'archivage pose archived_at (ADR-0035). */
  async transition({ id, to, at }: { id: number; to: "published" | "archived"; at: Date }): Promise<true> {
    const update = db().updateTable("exercises").where("id", "=", id)
    if (to === "published") {
      await update
        .set({ status: to, published_at: sql<Date>`COALESCE(published_at, ${at}::timestamp)`, archived_at: null, updated_at: at })
        .execute()
    } else if (to === "archived") await update.set({ status: to, archived_at: at, updated_at: at }).execute()
    else throw new RangeError(`transition impossible vers ${JSON.stringify(to)}`)
    return true
  }

  async hasSessions({ exerciseId }: { exerciseId: number }): Promise<boolean> {
    const row = await db().selectFrom("exercise_sessions").select("id").where("exercise_id", "=", exerciseId).limit(1).executeTakeFirst()
    return row !== undefined
  }

  async existingKeys({ essentialIds = null }: { essentialIds?: readonly number[] | null } = {}): Promise<Set<string>> {
    if (essentialIds?.length === 0) return new Set()
    const rows = await db()
      .selectFrom("exercises")
      .select(["essential_id", "title"])
      .$if(essentialIds !== null, (query) => query.where("essential_id", "in", essentialIds ?? []))
      .execute()
    return new Set(rows.map((row) => `${row.essential_id ?? ""}|${NaturalKey.normalize(row.title)}`))
  }

  async nextPositions({ essentialIds }: { essentialIds: readonly number[] }): Promise<Map<number, number>> {
    if (essentialIds.length === 0) return new Map()
    const rows = await db()
      .selectFrom("essentials")
      .leftJoin("exercises", "exercises.course_id", "essentials.course_id")
      .select(["essentials.id", sql<number>`COALESCE(MAX(exercises.position), 0) + 1`.as("next")])
      .where("essentials.id", "in", essentialIds)
      .groupBy("essentials.id")
      .execute()
    const positions = new Map(rows.map((row) => [row.id, row.next]))
    return new Map(
      essentialIds.map((id) => {
        const next = positions.get(id)
        if (next === undefined) throw new RangeError(`notion ${id} introuvable`)
        return [id, next]
      }),
    )
  }

  async draftPublicIds({ courseId, essentialId }: { courseId?: number | null; essentialId?: number | null }): Promise<string[]> {
    if (courseId == null && essentialId == null) return []
    const rows = await db()
      .selectFrom("exercises")
      .leftJoin("essentials", "essentials.id", "exercises.essential_id")
      .select("exercises.public_id")
      .where("exercises.status", "=", "draft")
      .where((eb) =>
        courseId != null
          ? // Un exercice de toute la leçon n'a pas de notion à attendre : il suit la leçon.
            eb.and([
              eb("exercises.course_id", "=", courseId),
              eb.or([eb("exercises.essential_id", "is", null), eb("essentials.status", "=", "published")]),
            ])
          : eb.and([eb("exercises.essential_id", "=", essentialId ?? null), eb("essentials.status", "=", "published")]),
      )
      .orderBy(sql`essentials.position NULLS LAST, essentials.id NULLS LAST, exercises.position, exercises.id`)
      .execute()
    return rows.map((row) => row.public_id)
  }

  async #reread(id: number): Promise<Exercise> {
    const exercise = await this.find({ id })
    if (!exercise) throw new Error(`exercice ${id} introuvable après écriture`)
    return exercise
  }
}

const exerciseRows = () =>
  db()
    .selectFrom("exercises")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .selectAll("exercises")
    .select(["courses.status as course_status", "essentials.status as essential_status"])

type ExerciseRow = Awaited<ReturnType<ReturnType<typeof exerciseRows>["execute"]>>[number]

/** Rendu tel quel : la colonne NOT NULL refuse null, comme en Rails, plutôt qu'une valeur inventée ici. */
const refusedIfNull = <T>(value: T | null): T => value as T

/** Les règles d'écriture de l'entité : titre sans espaces en trop, sujet vide absent. */
const editableAttributes = ({ title, statement, exerciseType }: NewExercise) => ({
  title: refusedIfNull(title === null ? null : squish(title)),
  statement: strippedOrNull(statement ?? null),
  exercise_type: exerciseType,
})

/** La leçon d'une notion est celle de la notion : une autre est refusée (course_id et notion ne se contredisent jamais). */
async function courseOf({ courseId = null, essentialId = null }: NewExercise): Promise<number> {
  if (essentialId !== null) {
    const essential = await db().selectFrom("essentials").select("course_id").where("id", "=", essentialId).executeTakeFirst()
    if (courseId !== null && courseId !== essential?.course_id) throw new EssentialOutsideCourse()
    if (!essential) throw new Error(`notion ${essentialId} introuvable`)
    return essential.course_id
  }
  if (courseId === null) throw new Error("un exercice de toute la leçon exige sa leçon")
  return courseId
}

async function nextCoursePosition(courseId: number): Promise<number> {
  const row = await db()
    .selectFrom("exercises")
    .select((eb) => eb.fn.max("position").as("last"))
    .where("course_id", "=", courseId)
    .executeTakeFirst()
  return (row?.last ?? 0) + 1
}

async function replaceAllQuestions(exerciseId: number, questions: readonly NewQuestion[]): Promise<void> {
  const former = db().selectFrom("questions").select("id").where("exercise_id", "=", exerciseId)
  // Clé « restrict » (ADR-0105) : les images quittent leurs questions avant elles, puis seules celles qui ne sont plus citées
  // partent, fichier compris.
  const previous = (await db().selectFrom("question_images").select("id").where("question_id", "in", former).execute()).map(({ id }) => id)
  if (previous.length > 0) await db().updateTable("question_images").set({ question_id: null }).where("id", "in", previous).execute()
  await db().deleteFrom("answers").where("question_id", "in", former).execute()
  await db().deleteFrom("questions").where("exercise_id", "=", exerciseId).execute()
  await writeQuestions(exerciseId, questions)
  if (previous.length > 0) await destroyUncited(previous)
}

async function writeQuestions(exerciseId: number, questions: readonly NewQuestion[]): Promise<void> {
  const now = new Date()
  for (const [index, question] of questions.entries()) {
    const { id } = await db()
      .insertInto("questions")
      .values({
        exercise_id: exerciseId,
        position: question.position ?? index + 1,
        content: question.content,
        explanation: question.explanation,
        question_type: question.questionType,
        numeric_tolerance: question.numericTolerance ?? null,
        image_description: question.imageDescription ?? null,
        hint: strippedOrNull(question.hint),
        points: question.points ?? 1,
        // ADR-0115 : une chaîne vide devient null, un critère vide est retiré ; les bornes sont celles de la base.
        unit: strippedOrNull(question.unit),
        starter: strippedOrNull(question.starter),
        criteria: (question.criteria ?? []).map(strip).filter((criterion) => criterion !== ""),
        created_at: now,
        updated_at: now,
      })
      .returning("id")
      .executeTakeFirstOrThrow()
    await attachImage(id, question.image ?? null)
    if (question.answers.length === 0) continue
    await db()
      .insertInto("answers")
      .values(
        question.answers.map((answer, rank) => ({
          question_id: id,
          position: answer.position ?? rank + 1,
          content: answer.content,
          correct: refusedIfNull(answer.correct),
          match_content: answer.matchContent ?? null,
          blank: answer.blank ?? 0,
          created_at: now,
          updated_at: now,
        })),
      )
      .execute()
  }
}

/** strip puis presence : une espace insécable seule ne reste pas non plus. */
function strippedOrNull(text: string | null | undefined): string | null {
  const stripped = strip(text ?? "")
  return isBlank(stripped) ? null : stripped
}

/** Seule une image qui n'est à aucune question se rattache : sinon l'enregistrement est refusé, plutôt que perdre l'image. */
async function attachImage(questionId: number, image: ContentImage | null): Promise<void> {
  if (!image) return
  const { numUpdatedRows } = await db()
    .updateTable("question_images")
    .set({ question_id: questionId, alt: isBlank(image.alt) ? null : image.alt })
    .where("public_id", "=", image.publicId)
    .where("question_id", "is", null)
    .executeTakeFirstOrThrow()
  if (numUpdatedRows !== 1n) throw new ImageUnavailable()
}

/** Les images que les nouvelles questions ne citent plus partent avec leur fichier ; le journal garde lesquelles. */
async function destroyUncited(previous: number[]): Promise<void> {
  const uncited = await db()
    .selectFrom("question_images")
    .select(["id", "public_id"])
    .where("id", "in", previous)
    .where("question_id", "is", null)
    .execute()
  if (uncited.length === 0) return

  for (const { id } of uncited) await destroyQuestionImage(id)
  log.info("question_images_deleted", { ids: uncited.map(({ id }) => id), public_ids: uncited.map((image) => image.public_id) })
}

async function hydrate(rows: ExerciseRow[]): Promise<Exercise[]> {
  if (rows.length === 0) return []
  const questions = await db()
    .selectFrom("questions")
    .selectAll()
    .where(
      "exercise_id",
      "in",
      rows.map(({ id }) => id),
    )
    .orderBy("position")
    .execute()
  const questionIds = questions.map(({ id }) => id)
  const [answers, images] =
    questionIds.length === 0
      ? [[], []]
      : [
          await db().selectFrom("answers").selectAll().where("question_id", "in", questionIds).orderBy("position").execute(),
          await db().selectFrom("question_images").selectAll().where("question_id", "in", questionIds).execute(),
        ]
  const answersOf = Map.groupBy(answers, (answer) => answer.question_id)
  const imageOf = new Map(images.map((image) => [image.question_id, image]))
  const questionsOf = Map.groupBy(questions, (question) => question.exercise_id)
  return rows.map((row) =>
    toExercise(
      row,
      (questionsOf.get(row.id) ?? []).map((question) => toQuestion(question, answersOf, imageOf)),
    ),
  )
}

const toExercise = (row: ExerciseRow, questions: Question[]): Exercise =>
  new Exercise({
    id: row.id,
    publicId: row.public_id,
    courseId: row.course_id,
    essentialId: row.essential_id,
    title: row.title,
    statement: row.statement,
    exerciseType: row.exercise_type as ExerciseType,
    position: row.position,
    authorId: row.author_id,
    status: row.status as ContentStatus,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    questions,
    statementBlocks: row.statement_blocks as Exercise["statementBlocks"],
    hint: row.hint,
    subjectId: row.subject_id,
    parentsPublished: row.course_status === "published" && (row.essential_status ?? "published") === "published",
  })

const toQuestion = (
  row: Selectable<QuestionsTable>,
  answersOf: Map<number, Selectable<AnswersTable>[]>,
  imageOf: Map<number | null, Selectable<QuestionImagesTable>>,
): Question => {
  const image = imageOf.get(row.id)
  return new Question({
    id: row.id,
    position: row.position,
    content: row.content,
    explanation: row.explanation,
    questionType: row.question_type,
    numericTolerance: row.numeric_tolerance,
    imageDescription: row.image_description,
    image: image ? toImage(image) : null,
    points: row.points,
    unit: row.unit,
    starter: row.starter,
    criteria: row.criteria,
    hint: row.hint,
    answers: (answersOf.get(row.id) ?? []).map(
      (answer) =>
        new Answer({
          id: answer.id,
          position: answer.position,
          content: answer.content,
          correct: answer.correct,
          matchContent: answer.match_content,
          blank: answer.blank,
        }),
    ),
  })
}

const toImage = (row: Selectable<QuestionImagesTable>): ContentImage =>
  new ContentImage({
    publicId: row.public_id,
    id: row.id,
    ownerId: row.question_id,
    alt: row.alt,
    contentType: row.content_type,
    byteSize: row.byte_size,
    width: row.width,
    height: row.height,
  })
