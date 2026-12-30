import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { TeacherMaterialsInput } from "../dtos/teacher-materials-input.ts"
import type { Actor } from "../entities/actor.ts"
import { TeacherMaterials } from "../entities/teacher-materials.ts"
import type { ManageOwnMaterialsPolicy } from "../policies/manage-own-materials-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { TeacherMaterialRepositoryPort } from "../ports/teacher-material-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  teacherMaterials: TeacherMaterialRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageOwnMaterialsPolicy
  clock: Clock
}

/** L'enseignant choisit ses matières (1 à 3) dans son établissement courant ; le changement est tracé (ADR-0103). */
export class UpdateTeacherMaterials {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Le compte et l'établissement sont ceux de l'acteur, jamais un paramètre. → forbidden | invalid (material_slugs : blank,
   * too_many, inclusion), rien n'est écrit
   */
  async call({ actor, dto, ip }: { actor: Actor | null; dto: TeacherMaterialsInput; ip: string | null }): Promise<Result> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    // Le compte d'abord : un formulaire forgé de 50 slugs ne déclenche pas 50 lectures. La saisie les a déjà dédoublonnés :
    // leur rang suffit à les compter.
    const counted = TeacherMaterials.build(dto.materialSlugs.map((_slug, rank) => rank))
    if (!counted.ok) return counted

    const materialIds: number[] = []
    for (const slug of dto.materialSlugs) {
      const material = await this.#deps.taxonomy.findMaterial({ slug })
      if (!material) return failure("invalid", { material_slugs: ["inclusion"] })
      materialIds.push(material.id)
    }

    const { userId, schoolId } = present(actor)
    return this.#store(userId, present(schoolId), materialIds, ip)
  }

  async #store(teacherId: number, schoolId: number, after: readonly number[], ip: string | null): Promise<Result> {
    const { teacherMaterials, auditLog, transaction, clock } = this.#deps
    const before = await teacherMaterials.materialIdsFor({ teacherId, schoolId })
    // Rien ne change (même ensemble, quel que soit l'ordre envoyé) : aucune écriture, aucune trace.
    if (isSameList(before, after)) return success()

    const now = clock.now()
    return transaction.call(async () => {
      // Retiré de l'établissement entre-temps : rien n'est écrit, rien n'est tracé.
      if (!(await teacherMaterials.replace({ teacherId, schoolId, materialIds: after, at: now }))) return failure("forbidden")

      await auditLog.record({
        action: "profile.materials_changed",
        actorId: teacherId,
        at: now,
        subjectType: "User",
        subjectId: teacherId,
        metadata: { school_id: schoolId, from: before, to: storedOrder(before, after) },
        ip,
      })
      return success()
    })
  }
}

const sorted = (ids: readonly number[]): number[] => [...ids].sort((a, b) => a - b)
const isSameList = (before: readonly number[], after: readonly number[]): boolean => sorted(before).join() === sorted(after).join()

/** L'ordre réellement stocké : les matières gardées gardent leur rang, les nouvelles suivent dans l'ordre envoyé. */
const storedOrder = (before: readonly number[], after: readonly number[]): number[] => [
  ...before.filter((id) => after.includes(id)),
  ...after.filter((id) => !before.includes(id)),
]
