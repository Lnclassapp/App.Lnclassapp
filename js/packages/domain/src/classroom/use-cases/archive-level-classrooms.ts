import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { ManageSchoolStructurePolicy } from "../../school/policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import { author, currentSchoolYear } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  schools: SchoolRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolStructurePolicy
  transaction: TransactionPort
  clock: Clock
}

/** Archive les classes actives d'un niveau pour l'année en cours (ADR-0088). */
export class ArchiveLevelClassrooms {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Mêmes droits que pour une classe ; rend le nombre de classes archivées. Refus : not_found (établissement), forbidden,
   * conflict { base: ["nothing_to_archive"] }.
   */
  async call({
    actor,
    schoolPublicId,
    levelId,
  }: {
    actor: Actor | null
    schoolPublicId: string
    levelId: number
  }): Promise<Result<number>> {
    const { classrooms, schools, auditLog, policy, transaction, clock } = this.#deps
    const school = await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed

    return transaction.call(async (): Promise<Result<number>> => {
      const count = await classrooms.archiveLevel({
        schoolId: school.id,
        schoolYear: currentSchoolYear(clock),
        levelId,
        at: clock.now(),
      })
      if (count === 0) return failure("conflict", { base: ["nothing_to_archive"] })

      await auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: clock.now(),
        subjectType: "School",
        subjectId: school.id,
        metadata: { change: "level_archived", level_id: levelId, classrooms_count: count },
      })
      return success(count)
    })
  }
}
