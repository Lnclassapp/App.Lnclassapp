import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { TeacherMaterialRepositoryPort } from "../../identity/ports/teacher-material-repository-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { School } from "../entities/school.ts"
import type { TeacherDeparture } from "../entities/teacher-departure.ts"
import { TeacherSchools } from "../entities/teacher-schools.ts"
import type { ManageSchoolTeachersPolicy } from "../policies/manage-school-teachers-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../ports/teacher-departure-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  users: UserRepositoryPort
  schools: SchoolRepositoryPort
  departures: TeacherDepartureRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolTeachersPolicy
  transaction: TransactionPort
  clock: Clock
  /** Il retrouve ses matières de cet établissement (ADR-0103 §4.4). */
  teacherMaterials: TeacherMaterialRepositoryPort
}

/** La direction réintègre un enseignant qu'elle a retiré (ADR-0071 §4.3). */
export class ReinstateTeacher {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * schoolId : celui de l'acteur, jamais un paramètre. L'établissement est lu, puis autorisé. Refus : forbidden, not_found,
   * conflict (base schools_limit : plafond atteint ; already_attached), rien n'est écrit.
   */
  async call(input: { actor: Actor | null; schoolId: number | null; teacherPublicId: string }): Promise<Result<User>> {
    const { users, schools, policy, clock } = this.#deps
    const { actor, schoolId, teacherPublicId } = input
    const school = schoolId === null ? null : await schools.findById({ id: schoolId })
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed

    const teacher = await users.findByPublicId({ publicId: teacherPublicId })
    const departure = teacher && school && (await this.#reinstatable(teacher, school))
    if (!teacher || !departure) return failure("not_found")

    return this.#reinstate(author(actor), teacher, departure, clock.now())
  }

  /** Un départ ouvert de cet établissement, qu'il ait rejoint un autre établissement depuis ou non (ADR-0094 §4.4). */
  async #reinstatable(teacher: User, school: School): Promise<TeacherDeparture | null> {
    if (teacher.role !== "teacher" || teacher.isAnonymized) return null
    return this.#deps.departures.openFor({ teacherId: teacher.id, schoolId: school.id })
  }

  /**
   * Le rattachement est la première écriture, sous le verrou du compte et le plafond : refusé, rien n'a été écrit avant lui.
   * Principal s'il n'a aucun autre établissement, secondaire sinon : le dépôt en décide sous le verrou.
   */
  #reinstate(actor: Actor, teacher: User, departure: TeacherDeparture, at: Date): Promise<Result<User>> {
    const { schools, departures, auditLog, transaction, teacherMaterials } = this.#deps
    const teacherId = teacher.id
    const { schoolId } = departure
    return transaction.call(async () => {
      const attached = await schools.attachTeacherWithinCap({ teacherId, schoolId, cap: TeacherSchools.MAX, at })
      if (!attached.ok) return attached

      await teacherMaterials.inherit({ teacherId, schoolId, fromSchoolId: null, at })
      await departures.close({ id: departure.id, reinstatedById: actor.userId, at })
      await auditLog.record({
        action: "teacher.reinstated",
        actorId: actor.userId,
        at,
        subjectType: "User",
        subjectId: teacherId,
        metadata: { school_id: schoolId },
      })
      return success(teacher)
    })
  }
}
