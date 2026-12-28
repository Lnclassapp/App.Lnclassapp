import { db, sql } from "@lnclass/db"
import type { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import type { SqlBool } from "kysely"
import { AudienceFilter } from "./audience-filter.ts"
import { CourseCatalogQuery } from "./course-catalog-query.ts"

type Exercise = { exercisePublicId: string; title: string; lessonName: string }
/** « resume » : la session en cours et le rang de la question où l'élève reprend ; « start » : à commencer. */
export type NextExerciseRow = Exercise &
  ({ kind: "resume"; sessionPublicId: string; resumeNumber: number } | { kind: "start"; sessionPublicId: null; resumeNumber: null })

type Candidate = Exercise & { id: number }
type ExerciseSession = {
  exercise_id: number
  status: string
  public_id: string
  answered_count: number
  started_at: Date
  completed_at: Date | null
}

const NO_NOTION_RANK = 2_147_483_647
const ORDER = sql`${CourseCatalogQuery.LESSON_NUMBER}, courses.name, courses.id,
  COALESCE(essentials.position, ${sql.lit(NO_NOTION_RANK)}), exercises.position, exercises.id`

const latest = <T>(rows: T[], at: (row: T) => Date | null): T | undefined => rows.toSorted((a, b) => Number(at(b)) - Number(at(a)))[0]

/** Le prochain exercice de l'élève dans une matière ou une leçon : celui en cours, sinon le suivant du dernier terminé. */
export class NextExerciseQuery {
  /** material : slug de matière, ou courseSlug : slug de leçon. null : rien à proposer. Deux requêtes au plus. */
  async call(input: {
    studentId: number
    audience: LevelAudience
    material?: string | null
    courseSlug?: string | null
  }): Promise<NextExerciseRow | null> {
    const candidates = await this.candidates(input.audience, input.material ?? null, input.courseSlug ?? null)
    if (candidates.length === 0) return null
    const sessions = await db()
      .selectFrom("exercise_sessions")
      .where("student_id", "=", input.studentId)
      .where(
        "exercise_id",
        "in",
        candidates.map(({ id }) => id),
      )
      .select(["exercise_id", "status", "public_id", "answered_count", "started_at", "completed_at"])
      .execute()
    return this.resume(candidates, sessions) ?? this.start(candidates, sessions)
  }

  /** Les exercices que l'élève peut lire, dans l'ordre du programme. */
  private candidates(audience: LevelAudience, material: string | null, courseSlug: string | null): Promise<Candidate[]> {
    let scope = db()
      .selectFrom("exercises")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .leftJoin("essentials", "essentials.id", "exercises.essential_id")
      .where("exercises.status", "=", "published")
      .where("exercises.archived_at", "is", null)
      .where("courses.status", "=", "published")
      .where(sql<SqlBool>`(essentials.id IS NULL OR essentials.status = 'published')`)
      .where(AudienceFilter.courses(audience))
    if (material !== null) scope = scope.where("materials.slug", "=", material)
    if (courseSlug !== null) scope = scope.where("courses.slug", "=", courseSlug)
    return scope
      .orderBy(ORDER)
      .select(["exercises.id", "exercises.public_id as exercisePublicId", "exercises.title", "courses.name as lessonName"])
      .execute()
  }

  private resume(candidates: Candidate[], sessions: ExerciseSession[]): NextExerciseRow | null {
    const started = latest(
      sessions.filter(({ status }) => status === "started"),
      (session) => session.started_at,
    )
    const candidate = started && candidates.find(({ id }) => id === started.exercise_id)
    if (!candidate) return null
    return { kind: "resume", ...exerciseOf(candidate), sessionPublicId: started.public_id, resumeNumber: started.answered_count + 1 }
  }

  private start(candidates: Candidate[], sessions: ExerciseSession[]): NextExerciseRow | null {
    const completed = sessions.filter(({ status }) => status === "completed")
    const done = new Set(completed.map((session) => session.exercise_id))
    // Une session terminée sans date garde son exercice terminé, mais n'est jamais « le dernier ».
    const last = latest(
      completed.filter((session) => session.completed_at !== null),
      (session) => session.completed_at,
    )
    const index = last ? candidates.findIndex(({ id }) => id === last.exercise_id) : candidates.length
    const pending = (candidate: Candidate) => !done.has(candidate.id)
    const found = candidates.slice(index + 1).find(pending) ?? candidates.find(pending)
    return found ? { kind: "start", ...exerciseOf(found), sessionPublicId: null, resumeNumber: null } : null
  }
}

const exerciseOf = ({ exercisePublicId, title, lessonName }: Candidate): Exercise => ({ exercisePublicId, title, lessonName })
