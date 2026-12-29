import { db } from "@lnclass/db"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { Medals } from "./medals.ts"

/**
 * scores : score_percent des sessions faites, ordre (completed_at, id) ; firstSessionId : la première ;
 * graded : les seuls scores notés, dans le même ordre. Une copie « À refaire » (Medals.EARNED_SQL) n'a pas de note (UDR-0207) ;
 * best et bestSessionId : la copie notée de score maximal, la plus récente à égalité (ADR-0079 §4.5). Sans copie notée, la
 * meilleure copie « À refaire » : l'enseignant peut l'ouvrir, sa note ne s'affiche pas.
 */
export type StudentScores = {
  studentId: number
  scores: number[]
  graded: number[]
  firstSessionId: number
  best: number
  bestSessionId: number
}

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
      .select(["classroom_assignment_id", "student_id", "id", "score_percent", Medals.EARNED_SQL.as("earned")])
      .$narrowType<{ classroom_assignment_id: number; score_percent: number }>()
      .execute()
    const byAssignment = new Map<number, Map<number, StudentScores>>()
    for (const { classroom_assignment_id, student_id, id, score_percent, earned } of sessions) {
      const students = byAssignment.get(classroom_assignment_id) ?? new Map<number, StudentScores>()
      byAssignment.set(classroom_assignment_id, students)
      const student = students.get(student_id) ?? firstCopy(student_id, id, score_percent)
      students.set(student_id, student)
      // Une première note remplace toute copie « À refaire » ; après une note, seule une note compte.
      const isBest = student.graded.length === 0 ? earned || score_percent >= student.best : earned && score_percent >= student.best
      if (isBest) Object.assign(student, { best: score_percent, bestSessionId: id })
      student.scores.push(score_percent)
      if (earned) student.graded.push(score_percent)
    }
    return new Map([...byAssignment].map(([id, students]) => [id, [...students.values()]]))
  },
}

const firstCopy = (studentId: number, id: number, score: number): StudentScores => ({
  studentId,
  scores: [],
  graded: [],
  firstSessionId: id,
  best: score,
  bestSessionId: id,
})
