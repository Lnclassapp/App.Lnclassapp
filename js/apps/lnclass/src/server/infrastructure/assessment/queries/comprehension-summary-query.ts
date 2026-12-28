import { Comprehension } from "@lnclass/domain/assessment/entities/comprehension"
import type { BadgeLevel, Mastery } from "@lnclass/domain/assessment/entities/grading"
import { AssignmentScores } from "./assignment-scores.ts"
import { Medals } from "./medals.ts"

/**
 * category : la dominante des meilleurs scores, null sous 5 élèves (pas encore lisible) ;
 * badgeCounts : la médaille gagnée par une session de l'assignation (Medals) de chaque élève qui l'a faite ; sans médaille, pas de palier.
 */
export type ComprehensionSummary = { category: Mastery | null; badgeCounts: Record<BadgeLevel, number> }

export const ComprehensionSummaryQuery = {
  /** → { assignment_id => ComprehensionSummary }, une entrée par id demandé, même sans aucun fait. */
  async for(input: { classroomId: number; assignmentIds: number[] }): Promise<Map<number, ComprehensionSummary>> {
    const scores = await AssignmentScores.for(input)
    // ADR-0097 §4.5 : seules les médailles gagnées par une session de ces assignations ; une autre classe n'existe pas ici.
    const medals = await Medals.byAssignment({ assignmentIds: input.assignmentIds })
    return new Map(
      input.assignmentIds.map((id) => {
        const students = scores.get(id) ?? []
        const levels = students.flatMap(({ studentId }) => medals.get(id)?.get(studentId) ?? [])
        return [
          id,
          summary(
            students.map((student) => Math.max(...student.scores)),
            levels,
          ),
        ]
      }),
    )
  },
}

function summary(bests: number[], levels: BadgeLevel[]): ComprehensionSummary {
  const counts: Partial<Record<Mastery, number>> = {}
  for (const best of bests) {
    const category = Comprehension.categoryFor(best)
    counts[category] = (counts[category] ?? 0) + 1
  }
  const badgeCounts: Record<BadgeLevel, number> = { bronze: 0, silver: 0, gold: 0, diamond: 0 }
  for (const level of levels) badgeCounts[level] += 1
  return { category: Comprehension.isReadable(bests.length) ? Comprehension.dominant(counts) : null, badgeCounts }
}
