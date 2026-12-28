import type { AssignmentRepositoryPort } from "../../classroom/ports/assignment-repository-port.ts"
import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ManageSchoolTeachersPolicy } from "../policies/manage-school-teachers-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../ports/teacher-departure-repository-port.ts"
import { Aborted, author, rescueAborted } from "./support.ts"

export type Detached = { readonly teacher: User; readonly classroomsCount: number; readonly assignmentsArchived: number }

type Dependencies = {
  schools: SchoolRepositoryPort
  users: UserRepositoryPort
  teachings: TeachingRepositoryPort
  assignments: AssignmentRepositoryPort
  departures: TeacherDepartureRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolTeachersPolicy
  transaction: TransactionPort
  clock: Clock
}

/** La direction retire un enseignant de son établissement (ADR-0071 §4.3). */
export class DetachTeacher {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * schoolId : celui du compte de la direction, jamais un paramètre (ADR-0065). Refus : forbidden (policy), not_found (compte
   * inconnu, non enseignant, anonymisé, ou non rattaché à cet établissement : un enseignant en attente n'a pas de rattachement).
   */
  call(input: { actor: Actor | null; schoolId: number | null; teacherPublicId: string }): Promise<Result<Detached>> {
    const { schools, users, policy, transaction, clock } = this.#deps
    const { actor, schoolId, teacherPublicId } = input
    return rescueAborted(async () => {
      const school = schoolId === null ? null : await schools.findById({ id: schoolId })
      const allowed = policy.call({ actor, school })
      if (!allowed.ok) return allowed

      const teacher = await users.findByPublicId({ publicId: teacherPublicId })
      if (schoolId === null || teacher?.role !== "teacher" || teacher.isAnonymized) return failure("not_found")

      return transaction.call(() => this.#detach(author(actor), schoolId, teacher, clock.now()))
    })
  }

  /**
   * Sous le verrou du compte (ADR-0094 §4.5) : un départ de l'enseignant au même moment attend, puis compte ce qui reste. Le
   * rattachement est supprimé d'abord : zéro ligne, il n'était pas de cet établissement (ou déjà retiré dans un autre onglet).
   */
  async #detach(actor: Actor, schoolId: number, teacher: User, at: Date): Promise<Result<Detached>> {
    const { schools, teachings, assignments, departures, auditLog } = this.#deps
    const teacherId = teacher.id
    await schools.lockTeacher({ teacherId })
    if ((await schools.detachTeacher({ teacherId, schoolId })) === 0) throw new Aborted(failure("not_found"))

    const classroomsCount = await teachings.withdrawAllInSchool({ teacherId, schoolId })
    const archivedById = actor.userId
    const assignmentsArchived = await assignments.archiveAllByTeacherInSchool({ teacherId, schoolId, archivedById, at })
    // ADR-0094 §4.4 : retiré de son principal, il garde ses autres établissements, sans écran d'attente.
    await schools.promotePrimary({ teacherId })
    await departures.record({ teacherId, schoolId, detachedById: actor.userId, at })
    await auditLog.record({
      action: "teacher.detached",
      actorId: actor.userId,
      at,
      subjectType: "User",
      subjectId: teacherId,
      metadata: { school_id: schoolId, classrooms_count: classroomsCount, assignments_archived: assignmentsArchived },
    })
    return success({ teacher, classroomsCount, assignmentsArchived })
  }
}
