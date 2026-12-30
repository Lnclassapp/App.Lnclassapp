import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { School } from "../entities/school.ts"
import { SchoolCode } from "../entities/school-code.ts"
import type { ManageSchoolStructurePolicy } from "../policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  schools: SchoolRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolStructurePolicy
  transaction: TransactionPort
  clock: Clock
}

/** Remplace le code d'un établissement ; l'ancien ne vaut plus rien, les enseignants rattachés restent. */
export class RegenerateSchoolCode {
  /** Un code tiré qui existe déjà est refusé par l'index unique : on en retire un autre, cinq fois au plus. */
  static readonly ATTEMPTS = 5
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** La policy est interrogée une fois l'établissement lu (ADR-0071 §4.2). Refus : not_found, forbidden, conflict (aucun code libre). */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<School>> {
    const { schools, auditLog, policy, transaction, clock } = this.#deps
    const school = await schools.findByPublicId({ publicId })
    if (school === null) return failure("not_found")

    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed

    const at = clock.now()
    return transaction.call(async () => {
      const replaced = await this.#replace(school, at)
      if (!replaced.ok) return replaced

      await auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at,
        subjectType: "School",
        subjectId: replaced.value.id,
        metadata: { change: "code_regenerated", public_id: replaced.value.publicId },
      })
      return replaced
    })
  }

  async #replace(school: School, at: Date): Promise<Result<School>> {
    let replaced: Result<School> = failure("conflict")
    for (let attempt = 0; attempt < RegenerateSchoolCode.ATTEMPTS && !replaced.ok; attempt += 1) {
      replaced = await this.#deps.schools.replaceSchoolCode({ id: school.id, schoolCode: SchoolCode.generate(), at })
    }
    return replaced
  }
}
