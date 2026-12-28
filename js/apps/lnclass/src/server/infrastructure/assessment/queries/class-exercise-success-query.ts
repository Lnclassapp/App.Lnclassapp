import { db } from "@lnclass/db"
import { ClassSuccess } from "@lnclass/domain/assessment/entities/class-success"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"

export class ClassExerciseSuccessQuery {
  /**
   * exerciseIds = les public_id des exercices de la feuille. Les élèves sont les présents de la classe (comme le suivi des
   * devoirs, ADR-0072 §4.4) ; les copies sont les terminées, de toute sorte, devoir ou exercice libre. Peu de requêtes pour toute
   * la feuille. → { exercise public_id => ClassSuccess }
   */
  async call(input: { classroomPublicId: string; exerciseIds: string[] }): Promise<Map<string, ClassSuccess>> {
    const { classroomPublicId, exerciseIds } = input
    if (exerciseIds.length === 0) return new Map()

    const classroom = await db().selectFrom("classrooms").where("public_id", "=", classroomPublicId).select("id").executeTakeFirst()
    if (!classroom) return new Map()

    const copies = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .where("exercise_sessions.status", "=", "completed")
      .where(
        "exercise_sessions.student_id",
        "in",
        AssignmentFollowUpQuery.presentStudents(classroom.id).select("classroom_students.student_id"),
      )
      .where("exercises.public_id", "in", exerciseIds)
      .select([
        "exercises.public_id as exerciseId",
        "exercise_sessions.student_id as studentId",
        "exercise_sessions.score_percent as score",
      ])
      .$narrowType<{ score: number }>()
      .execute()
    const { presentCount } = await AssignmentFollowUpQuery.presentStudents(classroom.id)
      .select((eb) => eb.fn.countAll<number>().as("presentCount"))
      .executeTakeFirstOrThrow()

    const byExercise = Map.groupBy(copies, (copy) => copy.exerciseId)
    return new Map(
      exerciseIds.map((exerciseId) => {
        const byStudent = Map.groupBy(byExercise.get(exerciseId) ?? [], (copy) => copy.studentId)
        const scoresByStudent = new Map([...byStudent].map(([studentId, rows]) => [studentId, rows.map((row) => row.score)]))
        return [exerciseId, ClassSuccess.build({ exerciseId, presentCount, scoresByStudent })]
      }),
    )
  }
}
