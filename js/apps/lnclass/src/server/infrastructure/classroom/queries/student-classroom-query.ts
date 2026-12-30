import { db, sql } from "@lnclass/db"
import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import type { RawBuilder, SqlBool } from "kysely"
import { Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import { AudienceFilter } from "#server/infrastructure/catalog/queries/audience-filter.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"
import { type StudentHomeGapRow, StudentHomeQuery } from "./student-home-query.ts"

/** assignedCount : les exercices du cours assignés à la classe (ADR-0072 : un cours ne s'assigne plus). */
export type StudentClassroomCourseRow = {
  slug: string
  name: string
  materialName: string
  materialSlug: string
  materialCategory: string
  assignedCount: number
}
/** lastSessionPublicId : sa dernière session terminée ; badgeLevel : sa médaille enregistrée sur l'exercice, null sans elle. */
export type StudentClassroomTreatedRow = {
  exercisePublicId: string
  title: string
  materialName: string
  materialSlug: string
  materialCategory: string
  bestScorePercent: number | null
  lastSessionPublicId: string
  lastCompletedAt: Date
  exerciseType: string
  badgeLevel: BadgeLevel | null
}
/**
 * Jamais de liste nominative ni le travail d'un autre élève (UDR-0011). hasTeacher : au moins un enseignant sur Lnclass, sinon
 * « Inviter mon enseignant » (UDR-0086 §3.3) ; schoolPublicId : ce que le QR de « Ma classe » encode ; pendingGaps : les fiches à
 * revoir, treatedExercises : ce que l'élève a terminé, les deux de son niveau.
 */
export type StudentClassroomQueryRow = {
  publicId: string
  classroomName: string
  levelName: string
  seriesName: string | null
  schoolName: string
  schoolPublicId: string
  schoolYear: string
  hasTeacher: boolean
  courses: StudentClassroomCourseRow[]
  pendingGaps: StudentHomeGapRow[]
  treatedExercises: StudentClassroomTreatedRow[]
}

// Lu dans la même requête que l'en-tête (ADR-0067). Un enseignant anonymisé n'est plus sur Lnclass : il ne masque pas l'invitation.
const HAS_TEACHER = sql<boolean>`EXISTS (SELECT 1 FROM teacher_classrooms
  INNER JOIN users ON users.id = teacher_classrooms.teacher_id AND users.anonymized_at IS NULL
  WHERE teacher_classrooms.classroom_id = classrooms.id)`

/** « Ma classe » (CL-22) : la classe principale active. */
export class StudentClassroomQuery {
  /** null : aucune classe principale active, l'élève n'a pas de classe à ouvrir. */
  async call({ studentId }: { studentId: number }): Promise<StudentClassroomQueryRow | null> {
    const row = await db()
      .selectFrom("classrooms")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .leftJoin("series", "series.id", "classrooms.series_id")
      .where(
        "classrooms.id",
        "in",
        db()
          .selectFrom("classroom_students")
          .where("student_id", "=", studentId)
          .where("primary", "=", true)
          .where("left_at", "is", null)
          .select("classroom_id"),
      )
      .where("classrooms.status", "=", "active")
      .select([
        "classrooms.id",
        "classrooms.public_id as publicId",
        "classrooms.name as classroomName",
        "levels.name as levelName",
        "series.name as seriesName",
        "schools.name as schoolName",
        "schools.public_id as schoolPublicId",
        "classrooms.school_year as schoolYear",
        HAS_TEACHER.as("hasTeacher"),
      ])
      .executeTakeFirst()
    if (!row) return null
    const { id, ...header } = row
    // UDR-0013, amendement du 2026-10-01 : rien d'un autre niveau que celui de l'élève.
    const ownLevel = AudienceFilter.courses(await new StudentAudienceQuery().call({ studentId }))
    return {
      ...header,
      courses: await courses(id, ownLevel),
      pendingGaps: await new StudentHomeQuery().pendingGaps({ studentId }),
      treatedExercises: await treatedExercises(studentId, ownLevel),
    }
  }
}

/** Les cours publiés d'un exercice publié assigné à la classe ; le plus récemment assigné d'abord. */
function courses(classroomId: number, ownLevel: RawBuilder<SqlBool>): Promise<StudentClassroomCourseRow[]> {
  return db()
    .selectFrom("courses")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .innerJoin("exercises", "exercises.course_id", "courses.id")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .innerJoin("classroom_assignments", (join) =>
      join.onRef("classroom_assignments.assignable_id", "=", "exercises.id").on("classroom_assignments.assignable_type", "=", "Exercise"),
    )
    .where("classroom_assignments.classroom_id", "=", classroomId)
    .where("classroom_assignments.status", "=", "active")
    .where("courses.status", "=", "published")
    .where("exercises.status", "=", "published")
    .where(sql<SqlBool>`(essentials.id IS NULL OR essentials.status = 'published')`)
    .where(ownLevel)
    .groupBy(["courses.id", "materials.id"])
    .orderBy((eb) => eb.fn.max("classroom_assignments.assigned_at"), "desc")
    .orderBy("courses.id")
    .select((eb) => [
      "courses.slug",
      "courses.name",
      "materials.name as materialName",
      "materials.slug as materialSlug",
      "materials.category as materialCategory",
      eb.fn.count<number>("exercises.id").distinct().as("assignedCount"),
    ])
    .execute()
}

/** DISTINCT ON garde, par exercice, la dernière session terminée ; la fenêtre lit avant ce tri le meilleur score noté (UDR-0207). */
async function treatedExercises(studentId: number, ownLevel: RawBuilder<SqlBool>): Promise<StudentClassroomTreatedRow[]> {
  const rows = await db()
    .selectFrom("exercise_sessions")
    .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .where("exercise_sessions.student_id", "=", studentId)
    .where("exercise_sessions.status", "=", "completed")
    .where(ownLevel)
    .distinctOn("exercise_sessions.exercise_id")
    .orderBy("exercise_sessions.exercise_id")
    .orderBy("exercise_sessions.completed_at", "desc")
    .orderBy("exercise_sessions.id", "desc")
    .select((eb) => [
      "exercises.public_id as exercisePublicId",
      "exercises.title",
      "materials.name as materialName",
      "materials.slug as materialSlug",
      "materials.category as materialCategory",
      sql<
        number | null
      >`MAX(exercise_sessions.score_percent) FILTER (WHERE ${Medals.EARNED_SQL}) OVER (PARTITION BY exercise_sessions.exercise_id)`.as(
        "bestScorePercent",
      ),
      "exercise_sessions.public_id as lastSessionPublicId",
      "exercise_sessions.completed_at as lastCompletedAt",
      "exercises.exercise_type as exerciseType",
      eb
        .selectFrom("exercise_badges")
        .whereRef("exercise_badges.student_id", "=", "exercise_sessions.student_id")
        .whereRef("exercise_badges.exercise_id", "=", "exercise_sessions.exercise_id")
        .select("exercise_badges.level")
        .as("badgeLevel"),
    ])
    .$narrowType<{ lastCompletedAt: Date; badgeLevel: BadgeLevel | null }>()
    .execute()
  return rows.sort((a, b) => b.lastCompletedAt.getTime() - a.lastCompletedAt.getTime())
}
