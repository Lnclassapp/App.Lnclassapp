import { db } from "@lnclass/db"
import { RemediationPick } from "@lnclass/domain/assessment/entities/remediation-pick"

/** exercisePublicId : null quand la fiche n'a plus aucun exercice publié (le lien mène alors à la notion de la leçon). */
export type RemediationProposal = { essentialSlug: string; courseSlug: string; exercisePublicId: string | null }

export class RemediationProposalsQuery {
  /**
   * essentialSlugs : restreint aux fiches nommées (la page de résultat n'en lit qu'une) ; null, toutes.
   * Fiche ou cours non publié : pas de page à ouvrir, pas de proposition. → { essential_slug => RemediationProposal }
   */
  async call(input: { studentId: number; essentialSlugs?: string[] | null }): Promise<Map<string, RemediationProposal>> {
    const { studentId, essentialSlugs = null } = input
    if (essentialSlugs?.length === 0) return new Map()

    let scope = db()
      .selectFrom("knowledge_gaps")
      .innerJoin("exercise_sessions", "exercise_sessions.id", "knowledge_gaps.source_session_id")
      .innerJoin("essentials", "essentials.id", "knowledge_gaps.essential_id")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .where("knowledge_gaps.student_id", "=", studentId)
      .where("knowledge_gaps.status", "=", "pending")
      .where("essentials.status", "=", "published")
      .where("courses.status", "=", "published")
    if (essentialSlugs) scope = scope.where("essentials.slug", "in", essentialSlugs)
    const gaps = await scope
      .select([
        "essentials.id as essentialId",
        "essentials.slug as essentialSlug",
        "courses.slug as courseSlug",
        "exercise_sessions.exercise_id as sourceExerciseId",
      ])
      .execute()
    if (gaps.length === 0) return new Map()

    const candidates = await this.#candidates(gaps.map((gap) => gap.essentialId))
    return new Map(
      gaps.map(({ essentialId, essentialSlug, courseSlug, sourceExerciseId }) => {
        const pick = RemediationPick.call({ exercises: candidates.get(essentialId) ?? [], sourceExerciseId })
        return [essentialSlug, { essentialSlug, courseSlug, exercisePublicId: pick?.publicId ?? null }]
      }),
    )
  }

  /** Les exercices publiés de chaque fiche, rangés par (position, id). → { essential_id => exercices } */
  async #candidates(essentialIds: number[]) {
    const rows = await db()
      .selectFrom("exercises")
      .where("essential_id", "in", essentialIds)
      .where("status", "=", "published")
      .orderBy("position")
      .orderBy("id")
      .select(["essential_id as essentialId", "id", "public_id as publicId", "exercise_type as exerciseType"])
      .execute()
    return Map.groupBy(rows, (row) => row.essentialId)
  }
}
