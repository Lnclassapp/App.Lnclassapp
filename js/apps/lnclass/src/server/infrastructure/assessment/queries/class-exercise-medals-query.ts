import { db } from "@lnclass/db"
import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { Medals } from "./medals.ts"

export type MedalTier = "gold" | "silver" | "bronze"
export type TierCounts = Record<MedalTier, number>

const RANK: Record<MedalTier, number> = { bronze: 0, silver: 1, gold: 2 }

export class ClassExerciseMedalsQuery {
  /** Le Diamant (sans-faute) se compte avec l'Or : la carte n'affiche que trois paliers. */
  static readonly TIER: Record<BadgeLevel, MedalTier> = { diamond: "gold", gold: "gold", silver: "silver", bronze: "bronze" }

  /**
   * exerciseIds = les public_id des exercices de la feuille. Seules les assignations actives de la classe comptent ; les élèves
   * sont les présents (ni partis, ni anonymisés, comme le suivi du devoir). Peu de requêtes, quel que soit le nombre d'exercices.
   * → { exercise public_id => { gold, silver, bronze } } ; un exercice sans assignation active est absent.
   */
  async call(input: { classroomPublicId: string; exerciseIds: string[] }): Promise<Map<string, TierCounts>> {
    const { classroomPublicId, exerciseIds } = input
    if (exerciseIds.length === 0) return new Map()

    const classroom = await db().selectFrom("classrooms").where("public_id", "=", classroomPublicId).select("id").executeTakeFirst()
    if (!classroom) return new Map()

    const rows = await db()
      .selectFrom("classroom_assignments")
      .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
      .where("classroom_assignments.classroom_id", "=", classroom.id)
      .where("classroom_assignments.status", "=", "active")
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where("exercises.public_id", "in", exerciseIds)
      .select(["classroom_assignments.id as assignmentId", "exercises.public_id as exerciseId"])
      .execute()
    if (rows.length === 0) return new Map()

    const present = await AssignmentFollowUpQuery.presentStudents(classroom.id).select("classroom_students.student_id").execute()
    const levels = await Medals.byAssignment({
      assignmentIds: rows.map((row) => row.assignmentId),
      studentIds: present.map((row) => row.student_id),
    })
    const byExercise = Map.groupBy(rows, (row) => row.exerciseId)
    return new Map([...byExercise].map(([exerciseId, group]) => [exerciseId, tally(group.map((row) => levels.get(row.assignmentId)))]))
  }
}

/** Un élève compte une fois par exercice, sur sa meilleure médaille (deux assignations actives de la même classe, au cas où). */
function tally(assignments: (Map<number, BadgeLevel> | undefined)[]): TierCounts {
  const best = new Map<number, MedalTier>()
  for (const [studentId, level] of assignments.flatMap((levels) => [...(levels ?? [])])) {
    const tier = ClassExerciseMedalsQuery.TIER[level]
    const known = best.get(studentId)
    if (!known || RANK[tier] > RANK[known]) best.set(studentId, tier)
  }
  const counts: TierCounts = { gold: 0, silver: 0, bronze: 0 }
  for (const tier of best.values()) counts[tier] += 1
  return counts
}
