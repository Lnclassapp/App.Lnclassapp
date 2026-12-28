import { db } from "@lnclass/db"
import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import { Medals } from "#server/infrastructure/assessment/queries/medals.ts"

/** La période de l'adhésion (UDR-0103 §3.1) ; current : non quittée et classe active (la classe d'aujourd'hui). */
export type StudentArchiveClassroomRow = {
  name: string
  levelName: string
  schoolName: string
  schoolYear: string
  joinedAt: Date
  leftAt: Date | null
  current: boolean
}
/** materialSlug : choisit l'illustration de la matière ; medal : celle de la session, null pour une copie vide ou presque vide. */
export type StudentArchiveResultRow = {
  exerciseTitle: string
  materialName: string
  materialSlug: string
  materialCategory: string
  scorePercent: number
  completedAt: Date
  medal: BadgeLevel | null
}
/** completedCount : le vrai total des exercices terminés, sans la limite de la liste (UDR-0090 §3.1). */
export type StudentArchive = {
  classrooms: StudentArchiveClassroomRow[]
  results: StudentArchiveResultRow[]
  completedCount: number
}

/** « Mon historique » de l'élève, même sans classe active ; aucun filtre de niveau : c'est son archive. Trois requêtes. */
export class StudentArchiveQuery {
  /** Les plus récents : la page reste légère après plusieurs années d'exercices. */
  static readonly RESULTS_LIMIT = 200

  readonly #resultsLimit: number

  constructor({ resultsLimit = StudentArchiveQuery.RESULTS_LIMIT }: { resultsLimit?: number } = {}) {
    this.#resultsLimit = resultsLimit
  }

  /** Ses classes de la plus récemment rejointe à la plus ancienne, ses exercices du plus récent au plus ancien. */
  async call({ studentId }: { studentId: number }): Promise<StudentArchive> {
    const { completedCount } = await completed(studentId)
      .select((eb) => eb.fn.countAll<number>().as("completedCount"))
      .executeTakeFirstOrThrow()
    return { classrooms: await classrooms(studentId), results: await this.#results(studentId), completedCount }
  }

  /** Une adhésion, même quittée, ou un exercice terminé : l'élève a une archive à consulter. */
  async any({ studentId }: { studentId: number }): Promise<boolean> {
    const joined = await db().selectFrom("classroom_students").where("student_id", "=", studentId).select("id").limit(1).executeTakeFirst()
    return joined !== undefined || (await completed(studentId).select("exercise_sessions.id").limit(1).executeTakeFirst()) !== undefined
  }

  async #results(studentId: number): Promise<StudentArchiveResultRow[]> {
    const rows = await completed(studentId)
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .orderBy("exercise_sessions.completed_at", "desc")
      .orderBy("exercise_sessions.id", "desc")
      .limit(this.#resultsLimit)
      .select([
        "exercises.title as exerciseTitle",
        "materials.name as materialName",
        "materials.slug as materialSlug",
        "materials.category as materialCategory",
        "exercise_sessions.score_percent as scorePercent",
        "exercise_sessions.completed_at as completedAt",
        Medals.EARNED_SQL.as("earned"),
      ])
      .$narrowType<{ scorePercent: number; completedAt: Date }>()
      .execute()
    return rows.map(({ earned, ...row }) => ({ ...row, medal: Grading.sessionMedal(row.scorePercent, { earned }) }))
  }
}

async function classrooms(studentId: number): Promise<StudentArchiveClassroomRow[]> {
  const rows = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_students.student_id", "=", studentId)
    .orderBy("classroom_students.joined_at", "desc")
    .orderBy("classroom_students.id", "desc")
    .select([
      "classrooms.name",
      "levels.name as levelName",
      "schools.name as schoolName",
      "classrooms.school_year as schoolYear",
      "classroom_students.joined_at as joinedAt",
      "classroom_students.left_at as leftAt",
      "classrooms.status",
    ])
    .execute()
  return rows.map(({ status, ...row }) => ({ ...row, current: row.leftAt === null && status === "active" }))
}

const completed = (studentId: number) =>
  db()
    .selectFrom("exercise_sessions")
    .where("exercise_sessions.student_id", "=", studentId)
    .where("exercise_sessions.status", "=", "completed")
