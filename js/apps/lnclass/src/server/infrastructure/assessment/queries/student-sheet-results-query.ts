import { db, sql } from "@lnclass/db"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { ClassExerciseMedalsQuery, type MedalTier } from "./class-exercise-medals-query.ts"
import { Medals } from "./medals.ts"

/**
 * tier : le Diamant se compte avec l'Or, comme sur la carte de l'enseignant ; null sans médaille gagnée (« À refaire »).
 * sessionPublicId : la page de résultat de cette copie.
 */
export type StudentSheetDone = { sessionPublicId: string; tier: MedalTier | null; gradeOn20: number }
/** done : absent, pas encore fait ; due : l'échéance (ou null) des devoirs à rendre. Clés : public_id des exercices. */
export type StudentSheetResults = { done: Map<string, StudentSheetDone>; due: Map<string, CalendarDate | null> }

export class StudentSheetResultsQuery {
  static get EMPTY(): StudentSheetResults {
    return { done: new Map(), due: new Map() }
  }

  /**
   * Deux ou trois lectures, quel que soit le nombre d'exercices ; seul l'élève donné est lu. Une copie vide (aucune réponse) n'est
   * pas faite. duePublicIds : les exercices que la feuille dit à rendre (PrepareSheetsQuery, exercise.due).
   */
  async call(input: { studentId: number; exercisePublicIds: string[]; duePublicIds?: string[] }): Promise<StudentSheetResults> {
    if (input.exercisePublicIds.length === 0) return StudentSheetResultsQuery.EMPTY

    return {
      done: await this.#done(input.studentId, input.exercisePublicIds),
      due: await this.#due(input.studentId, input.duePublicIds ?? []),
    }
  }

  /** Une copie par exercice parmi les traitées : d'abord celles qui gagnent une médaille, puis la meilleure note, puis la plus récente. */
  async #done(studentId: number, exercisePublicIds: string[]): Promise<Map<string, StudentSheetDone>> {
    const copies = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .where("exercise_sessions.student_id", "=", studentId)
      .where("exercise_sessions.status", "=", "completed")
      .where("exercises.public_id", "in", exercisePublicIds)
      .where(Medals.TREATED_SQL)
      .distinctOn("exercises.public_id")
      .orderBy("exercises.public_id")
      .orderBy(Medals.EARNED_SQL, "desc")
      .orderBy("exercise_sessions.score_percent", "desc")
      .orderBy("exercise_sessions.completed_at", "desc")
      .orderBy("exercise_sessions.id", "desc")
      .select([
        "exercises.public_id as exerciseId",
        "exercise_sessions.public_id as sessionPublicId",
        "exercise_sessions.score_percent as score",
        Medals.EARNED_SQL.as("earned"),
      ])
      .$narrowType<{ score: number }>()
      .execute()
    return new Map(
      copies.map(({ exerciseId, sessionPublicId, score, earned }) => {
        const medal = Grading.sessionMedal(score, { earned })
        return [exerciseId, { sessionPublicId, tier: medal && ClassExerciseMedalsQuery.TIER[medal], gradeOn20: Grading.gradeOn20(score) }]
      }),
    )
  }

  /** Les assignations actives de sa classe principale, comme PendingAssignmentRepository (qui dit lesquelles sont à rendre). */
  async #due(studentId: number, duePublicIds: string[]): Promise<Map<string, CalendarDate | null>> {
    if (duePublicIds.length === 0) return new Map()

    const classrooms = db()
      .selectFrom("classroom_students")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .where("classroom_students.student_id", "=", studentId)
      .where("classroom_students.primary", "=", true)
      .where("classroom_students.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .select("classroom_students.classroom_id")
    const rows = await db()
      .selectFrom("classroom_assignments")
      .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
      .where("classroom_assignments.classroom_id", "in", classrooms)
      .where("classroom_assignments.status", "=", "active")
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where("exercises.public_id", "in", duePublicIds)
      .groupBy("exercises.public_id")
      .select("exercises.public_id as exerciseId")
      .select(sql<CalendarDate | null>`MIN(classroom_assignments.due_on)`.as("dueOn"))
      .execute()
    return new Map(rows.map((row) => [row.exerciseId, row.dueOn]))
  }
}
