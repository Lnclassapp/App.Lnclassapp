import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { ManageSchoolStructurePolicy } from "../../school/policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import { author, isInCurrentYear } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  schools: SchoolRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolStructurePolicy
  transaction: TransactionPort
  clock: Clock
}

type Input = { actor: Actor | null; schoolPublicId: string; classroomPublicId: string }

/** Archive une classe, quel que soit son contenu (ADR-0088). */
export class ArchiveClassroom {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Tout statut d'établissement pour l'équipe ; la direction, son seul établissement actif. Refus : not_found (établissement, classe
   * hors de lui ou de l'année), forbidden, conflict { base: ["already_archived"] }.
   */
  async call({ actor, schoolPublicId, classroomPublicId }: Input): Promise<Result<Classroom>> {
    const { classrooms, schools, auditLog, policy, transaction, clock } = this.#deps
    const school = await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed
    const classroom = await classrooms.findByPublicId({ publicId: classroomPublicId })
    if (!isInCurrentYear(classroom, school, clock)) return failure("not_found")

    return transaction.call(async () => {
      const changed = await classrooms.archive({ id: classroom.id, at: clock.now() })
      if (!changed.ok) return changed

      await auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: clock.now(),
        subjectType: "School",
        subjectId: school.id,
        metadata: { change: "classroom_archived", classroom_public_id: changed.value.publicId, name: changed.value.name },
      })
      return changed
    })
  }
}
