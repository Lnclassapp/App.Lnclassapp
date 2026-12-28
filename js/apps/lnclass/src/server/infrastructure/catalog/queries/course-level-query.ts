import { db } from "@lnclass/db"

/** Une seule clé : le slug ou l'id du cours, le public_id ou l'id d'un exercice, le public_id d'une session. */
export type CourseLevelKey = {
  courseSlug?: string | null
  courseId?: number | null
  exercisePublicId?: string | null
  exerciseId?: number | null
  sessionPublicId?: string | null
}
export type CourseLevel = { levelId: number; seriesId: number | null }

/** Le niveau et la série du cours d'un contenu, que juge ReadOwnLevelPolicy. */
export class CourseLevelQuery {
  /** null : inconnu. Un exercice de toute la leçon n'a pas de fiche : son cours se lit par exercises.course_id. */
  async call({
    courseSlug = null,
    courseId = null,
    exercisePublicId = null,
    exerciseId = null,
    sessionPublicId = null,
  }: CourseLevelKey): Promise<CourseLevel | null> {
    const courses = db().selectFrom("courses")
    const exercises = db().selectFrom("exercises").select("exercises.course_id")
    const scope =
      courseSlug !== null
        ? courses.where("slug", "=", courseSlug)
        : courseId !== null
          ? courses.where("id", "=", courseId)
          : courses.where(
              "id",
              "in",
              exercisePublicId !== null
                ? exercises.where("public_id", "=", exercisePublicId)
                : exerciseId !== null
                  ? exercises.where("id", "=", exerciseId)
                  : exercises
                      .innerJoin("exercise_sessions", "exercise_sessions.exercise_id", "exercises.id")
                      .where("exercise_sessions.public_id", "=", sessionPublicId ?? ""),
            )
    const course = await scope.select(["level_id as levelId", "series_id as seriesId"]).limit(1).executeTakeFirst()
    return course ?? null
  }
}
