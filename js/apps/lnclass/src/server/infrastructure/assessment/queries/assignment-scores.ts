import { db } from "@lnclass/db"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"

/**
 * scores : score_percent des sessions faites, ordre (completed_at, id) ; firstSessionId : la première ;
 * bestSessionId : la session de score maximal, la plus récente à égalité (ADR-0079 §4.5).
 */
export type StudentScores = { studentId: number; scores: number[]; firstSessionId: number; bestSessionId: number }

export const AssignmentScores = {
  /**
   * → { assignment_id => [StudentScores] } ; une assignation que personne n'a faite est absente.
   * « Fait » et « présent » : la définition de l'ADR-0072 §4.4 (AssignmentFollowUpQuery.presentStudents).
   * Une session de remédiation sur l'exercice assigné, c'est faire cet exercice : elle compte (ADR-0079 §4.1).
   * studentId : la fiche d'un élève (ADR-0097 §4.3) ne lit que lui, présent ; null, toute la classe.
   */
  async for(input: { classroomId: number; assignmentIds: number[]; studentId?: number | null }): Promise<Map<number, StudentScores[]>> {
    const { classroomId, assignmentIds, studentId = null } = input
    if (assignmentIds.length === 0) return new Map()

    let present = AssignmentFollowUpQuery.presentStudents(classroomId).select("classroom_students.student_id")
    if (studentId !== null) present = present.where("classroom_students.student_id", "=", studentId)
    const sessions = await db()
      .selectFrom("exercise_sessions")
      .where("classroom_assignment_id", "in", assignmentIds)
      .where("status", "=", "completed")
      .where("student_id", "in", present)
      .orderBy("classroom_assignment_id")
      .orderBy("student_id")
      .orderBy("completed_at")
      .orderBy("id")
      .select(["classroom_assignment_id", "student_id", "id", "score_percent"])
      .$narrowType<{ classroom_assignment_id: number; score_percent: number }>()
      .execute()
    const byAssignment = new Map<number, Map<number, StudentScores>>()
    for (const { classroom_assignment_id, student_id, id, score_percent } of sessions) {
      const students = byAssignment.get(classroom_assignment_id) ?? new Map<number, StudentScores>()
      byAssignment.set(classroom_assignment_id, students)
      const student = students.get(student_id)
      if (!student) {
        students.set(student_id, { studentId: student_id, scores: [score_percent], firstSessionId: id, bestSessionId: id })
        continue
      }
      if (score_percent >= Math.max(...student.scores)) student.bestSessionId = id
      student.scores.push(score_percent)
    }
    return new Map([...byAssignment].map(([id, students]) => [id, [...students.values()]]))
  },
}
