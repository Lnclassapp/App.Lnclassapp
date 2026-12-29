import { db, isForeignKeyViolation, isUniqueViolation, sql, transaction } from "@lnclass/db"
import { Course } from "@lnclass/domain/catalog/entities/course"
import { StudentActivity } from "@lnclass/domain/catalog/entities/student-activity"
import {
  type CourseKey,
  type CourseRepositoryPort,
  type CourseStatuses,
  courseKey,
  type DeletedCourseCounts,
} from "@lnclass/domain/catalog/ports/course-repository-port"
import type { ContentStatus } from "@lnclass/domain/shared/content-status"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { destroyQuestionImage } from "#server/infrastructure/assessment/repositories/question-image-store.ts"
import { actionTextHtml, RichTextSanitizer } from "#server/infrastructure/shared/rich-text-sanitizer.ts"
import { affected, anyOf, frozenSlug, required, transitionContent } from "./rows.ts"

const KEY = ["id", "slug", "name", "level_id", "material_id", "series_id"] as const

export class CourseRepository implements CourseRepositoryPort {
  async findBySlug({ slug }: { slug: string }): Promise<Course | null> {
    const row = await db().selectFrom("courses").select("id").where("slug", "=", slug).executeTakeFirst()
    return row ? read(row.id) : null
  }

  create({ course }: { course: Course }): Promise<Result<Course>> {
    return persist(async () => {
      const now = new Date()
      const { id } = await db()
        .insertInto("courses")
        .values({
          slug: slugOf(course) ?? (await frozenSlug("courses", course.name)),
          ...editableColumns(course),
          author_id: required(course.authorId),
          status: course.status,
          created_at: now,
          updated_at: now,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
      await insertText(id, storedText(course), now)
      return id
    })
  }

  /** Le slug, l'auteur et le statut ne changent pas ici ; rien de changé, rien d'écrit. */
  async update({ course }: { course: Course }): Promise<Result<Course>> {
    const current = await db().selectFrom("courses").selectAll().where("id", "=", course.id).executeTakeFirstOrThrow()
    const text = await textOf(course.id)
    const columns = editableColumns(course)
    const body = storedText(course)
    const isChanged = Object.entries(columns).some(([column, value]) => current[column as keyof typeof columns] !== value)
    const isTextChanged = !text || text.body !== body
    return persist(async () => {
      const now = new Date()
      if (isChanged || isTextChanged)
        await db()
          .updateTable("courses")
          .set({ ...columns, updated_at: now })
          .where("id", "=", current.id)
          .execute()
      if (!text) await insertText(current.id, body, now)
      else if (isTextChanged)
        await db().updateTable("action_text_rich_texts").set({ body, updated_at: now }).where("id", "=", text.id).execute()
      return current.id
    })
  }

  transition(input: { id: number; to: ContentStatus; at: Date }): Promise<void> {
    return transitionContent("courses", input)
  }

  async existingKeys(): Promise<ReadonlySet<CourseKey>> {
    return new Set((await keyRows()).map(keyOf))
  }

  async idsByKey(): Promise<ReadonlyMap<CourseKey, number>> {
    return new Map((await keyRows()).map((row) => [keyOf(row), row.id]))
  }

  async takenSlugs(): Promise<Set<string>> {
    return new Set((await db().selectFrom("courses").select("slug").execute()).map((row) => row.slug))
  }

  async slugsByKey(): Promise<ReadonlyMap<CourseKey, string>> {
    return new Map((await keyRows()).map((row) => [keyOf(row), row.slug]))
  }

  /** ADR-0116 §4.4 : la leçon, ses notions et ses exercices sont lus sous verrou, dans la transaction de l'appelant. */
  async statusForUpdate({ id }: { id: number }): Promise<CourseStatuses | null> {
    const course = await db().selectFrom("courses").select("status").where("id", "=", id).forUpdate().executeTakeFirst()
    if (!course) return null
    const essentials = await db().selectFrom("essentials").select("status").where("course_id", "=", id).forUpdate().execute()
    const exercises = await db().selectFrom("exercises").select("status").where("course_id", "=", id).forUpdate().execute()
    return {
      course: course.status as ContentStatus,
      contents: [...essentials, ...exercises].map(({ status }) => status as ContentStatus),
    }
  }

  /** ADR-0075 §5 : une ligne par classe, quel que soit le nombre de ses assignations actives, en une requête. */
  async assignedClassroomLevels({ id }: { id: number }): Promise<(readonly [levelId: number, seriesId: number | null])[]> {
    const { rows } = await sql<{ level_id: number; series_id: number | null }>`
      SELECT level_id, series_id FROM classrooms WHERE id IN (
        SELECT classroom_id FROM classroom_assignments
        JOIN exercises ON exercises.id = classroom_assignments.assignable_id AND classroom_assignments.assignable_type = 'Exercise'
        WHERE classroom_assignments.status = 'active' AND exercises.course_id = ${id})`.execute(db())
    return rows.map((row) => [row.level_id, row.series_id] as const)
  }

  /**
   * Une réponse se rattache à la leçon par sa question ou par sa séance. essential_reads → essentials est en ON DELETE CASCADE : seule
   * cette lecture empêche d'effacer une lecture d'élève. Un devoir archivé compte comme un actif.
   */
  async studentActivity({ id }: { id: number }): Promise<StudentActivity> {
    const { rows } = await sql<{ [Source in keyof typeof SOURCES]: number }>`
      WITH lesson_exercises AS MATERIALIZED (SELECT id FROM exercises WHERE course_id = ${id}),
           lesson_essentials AS MATERIALIZED (SELECT id FROM essentials WHERE course_id = ${id}),
           lesson_sessions AS MATERIALIZED (SELECT id FROM exercise_sessions WHERE exercise_id IN (SELECT id FROM lesson_exercises)),
           lesson_questions AS MATERIALIZED (SELECT id FROM questions WHERE exercise_id IN (SELECT id FROM lesson_exercises))
      SELECT ${sql.join(Object.entries(SOURCES).map(([name, source]) => sql`(SELECT COUNT(*)::int FROM ${source}) AS ${sql.ref(name)}`))}`.execute(
      db(),
    )
    const [counts] = rows
    return counts ? new StudentActivity(counts) : StudentActivity.none()
  }

  /**
   * Ordre des verrous : leçon, notions, exercices, questions (celui de ContentTreeWriter.replaceDraft, sans interblocage avec un import).
   * Une trace écrite en même temps prend FOR KEY SHARE sur sa ligne parente : elle attend la fin de la transaction.
   */
  async lockForDeletion({ id }: { id: number }): Promise<StudentActivity | null> {
    if (!(await db().selectFrom("courses").select("id").where("id", "=", id).forUpdate().executeTakeFirst())) return null
    await db().selectFrom("essentials").select("id").where("course_id", "=", id).orderBy("id").forUpdate().execute()
    const exercises = await db().selectFrom("exercises").select("id").where("course_id", "=", id).orderBy("id").forUpdate().execute()
    await sql`SELECT id FROM questions WHERE exercise_id = ${anyOf(exercises.map((row) => row.id))} ORDER BY id FOR UPDATE`.execute(db())
    return this.studentActivity({ id })
  }

  /** Du plus dépendant au moins dépendant ; aucune table d'élève n'est touchée : la clé RESTRICT d'une trace oubliée lève. */
  async delete({ id }: { id: number }): Promise<DeletedCourseCounts> {
    const exercises = await db().selectFrom("exercises").select("id").where("course_id", "=", id).execute()
    const exerciseIds = anyOf(exercises.map((row) => row.id))
    const questions = await sql<{ id: number }>`SELECT id FROM questions WHERE exercise_id = ${exerciseIds}`.execute(db())
    const ids = questions.rows.map((row) => row.id)
    return {
      question_images: await destroyImagesOf(ids),
      answers: await affected(sql`DELETE FROM answers WHERE question_id = ${anyOf(ids)}`),
      questions: await affected(sql`DELETE FROM questions WHERE id = ${anyOf(ids)}`),
      exercises: await affected(sql`DELETE FROM exercises WHERE id = ${exerciseIds}`),
      subjects: await affected(sql`DELETE FROM subjects WHERE course_id = ${id}`),
      essentials: await affected(sql`DELETE FROM essentials WHERE course_id = ${id}`),
      course_text: await affected(sql`DELETE FROM action_text_rich_texts WHERE record_type = 'Orm::Course' AND record_id = ${id}`),
      courses: await affected(sql`DELETE FROM courses WHERE id = ${id}`),
    }
  }
}

/** Détruites une à une : leurs fichiers sont purgés après la validation. → le nombre d'images */
export async function destroyImagesOf(questionIds: readonly number[]): Promise<number> {
  const query = sql<{ id: number }>`SELECT id FROM question_images WHERE question_id = ${anyOf(questionIds)} ORDER BY id`
  const { rows } = await query.execute(db())
  for (const { id } of rows) await destroyQuestionImage(id)
  return rows.length
}

const SOURCES = {
  sessions: sql`lesson_sessions`,
  attempts: sql`question_attempts WHERE question_id IN (SELECT id FROM lesson_questions)
                OR exercise_session_id IN (SELECT id FROM lesson_sessions)`,
  badges: sql`exercise_badges WHERE exercise_id IN (SELECT id FROM lesson_exercises)`,
  reads: sql`essential_reads WHERE essential_id IN (SELECT id FROM lesson_essentials)`,
  gaps: sql`knowledge_gaps WHERE essential_id IN (SELECT id FROM lesson_essentials)`,
  offlinePacks: sql`offline_pack_deliveries WHERE exercise_id IN (SELECT id FROM lesson_exercises)`,
  assignments: sql`classroom_assignments WHERE assignable_type = 'Exercise' AND assignable_id IN (SELECT id FROM lesson_exercises)`,
}

const keyRows = () => db().selectFrom("courses").select(KEY).execute()
const keyOf = (row: { name: string; level_id: number; material_id: number; series_id: number | null }): CourseKey =>
  courseKey(row.name, { levelId: row.level_id, materialId: row.material_id, seriesId: row.series_id })

const editableColumns = (course: Course) => ({
  name: course.name,
  subtitle: course.subtitle,
  level_id: required(course.levelId),
  series_id: course.seriesId,
  material_id: required(course.materialId),
})

/** Le slug fourni par l'appelant, sinon null : l'entité lève quand on le lit sans l'avoir. */
const slugOf = (course: Course): string | null => {
  try {
    return course.slug
  } catch {
    return null
  }
}

/** Assaini à l'écriture, puis dans la forme qu'Action Text enregistre. */
const storedText = (course: Course): string | null => {
  const content = RichTextSanitizer.call(course.content)
  return content === null ? null : actionTextHtml(content)
}

const textOf = (courseId: number) =>
  db()
    .selectFrom("action_text_rich_texts")
    .select(["id", "body"])
    .where("record_type", "=", "Orm::Course")
    .where("record_id", "=", courseId)
    .where("name", "=", "content")
    .executeTakeFirst()

const insertText = (courseId: number, body: string | null, now: Date) =>
  db()
    .insertInto("action_text_rich_texts")
    .values({ record_type: "Orm::Course", record_id: courseId, name: "content", body, created_at: now, updated_at: now })
    .execute()

async function read(id: number): Promise<Course> {
  const row = await db().selectFrom("courses").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
  const text = await textOf(id)
  return new Course({
    id: row.id,
    slug: row.slug,
    name: row.name,
    subtitle: row.subtitle,
    levelId: row.level_id,
    seriesId: row.series_id,
    materialId: row.material_id,
    authorId: row.author_id,
    status: row.status as ContentStatus,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    content: text?.body == null ? null : actionTextHtml(text.body),
  })
}

/** Point de sauvegarde : traduit seulement une violation d'index unique, sans casser la transaction du use case. */
async function persist(write: () => Promise<number>): Promise<Result<Course>> {
  try {
    return success(await read(await transaction(write, { requiresNew: true })))
  } catch (error) {
    // Le niveau, la série ou la matière vient d'être supprimé : la même réponse que pour un slug inconnu.
    const [, gone] = (isForeignKeyViolation(error) && error.detail?.match(/^Key \((level|series|material)_id\)=/)) || []
    if (gone) return failure("invalid", { [`${gone}_slug`]: ["inclusion"] })
    if (!isUniqueViolation(error)) throw error
    return failure("conflict", { name: ["taken"] })
  }
}
