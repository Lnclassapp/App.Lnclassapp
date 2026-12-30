import type { AssignmentRepositoryPort } from "../../classroom/ports/assignment-repository-port.ts"
import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { School } from "../entities/school.ts"
import type { LeaveSchoolPolicy } from "../policies/leave-school-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { Aborted, rescueAborted } from "./support.ts"

export type Left = { readonly school: School; readonly classroomsCount: number; readonly assignmentsArchived: number }

const LAST_SCHOOL = failure("forbidden", { base: ["last_school"] })

type Dependencies = {
  schools: SchoolRepositoryPort
  teachings: TeachingRepositoryPort
  assignments: AssignmentRepositoryPort
  auditLog: AuditLogPort
  policy: LeaveSchoolPolicy
  transaction: TransactionPort
  clock: Clock
}

/** Un enseignant quitte l'un de ses établissements (ADR-0094 §4.4). */
export class LeaveSchool {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden (dernier établissement : base last_school ; autre rôle), not_found (inconnu ou non rattaché). */
  call({ actor, schoolPublicId }: { actor: Actor | null; schoolPublicId: string | null }): Promise<Result<Left>> {
    const { schools, policy, transaction, clock } = this.#deps
    return rescueAborted(async () => {
      if (!actor?.isTeacher) return failure("forbidden")

      const school = schoolPublicId === null ? null : await schools.findByPublicId({ publicId: schoolPublicId })
      const schoolIds = await schools.schoolIdsFor({ teacherId: actor.userId })
      const attached = school !== null && schoolIds.includes(school.id)
      const allowed = policy.call({ actor, attached, schoolsCount: schoolIds.length })
      if (!allowed.ok) return allowed
      if (school === null) return failure("not_found")

      return transaction.call(() => this.#leave(actor, school, clock.now()))
    })
  }

  /**
   * Mêmes effets qu'un retrait par la direction (ADR-0071), sans barrière de retour ; les sessions, résultats et devoirs
   * archivés restent (ADR-0036). Sous le verrou du compte, la règle est rejouée sur un compte frais : deux départs simultanés,
   * ou un départ et un retrait par la direction, se sérialisent. La ligne déjà supprimée, ou plus aucun établissement après
   * celui-ci, annulent tout.
   */
  async #leave(actor: Actor, school: School, at: Date): Promise<Result<Left>> {
    const { schools, teachings, assignments, auditLog, policy } = this.#deps
    const teacherId = actor.userId
    const schoolId = school.id
    await schools.lockTeacher({ teacherId })
    const schoolIds = await schools.schoolIdsFor({ teacherId })
    const allowed = policy.call({ actor, attached: schoolIds.includes(schoolId), schoolsCount: schoolIds.length })
    if (!allowed.ok) throw new Aborted(allowed)
    if ((await schools.detachTeacher({ teacherId, schoolId })) === 0) throw new Aborted(failure("not_found"))

    const classroomsCount = await teachings.withdrawAllInSchool({ teacherId, schoolId })
    const assignmentsArchived = await assignments.archiveAllByTeacherInSchool({ teacherId, schoolId, archivedById: teacherId, at })
    if ((await schools.promotePrimary({ teacherId })) === null) throw new Aborted(LAST_SCHOOL)

    await auditLog.record({
      action: "teacher.left",
      actorId: teacherId,
      at,
      subjectType: "User",
      subjectId: teacherId,
      metadata: { school_id: schoolId, classrooms_count: classroomsCount, assignments_archived: assignmentsArchived },
    })
    return success({ school, classroomsCount, assignmentsArchived })
  }
}
