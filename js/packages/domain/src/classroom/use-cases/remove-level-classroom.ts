import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { ManageSchoolStructurePolicy } from "../../school/policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Classroom } from "../entities/classroom.ts"
import { ClassroomNumbering } from "../entities/classroom-numbering.ts"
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

/** « − » : supprime la dernière classe d'un couple niveau/série, si elle n'a jamais servi (ADR-0059). */
export class RemoveLevelClassroom {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * classroomPublicId : la classe que la confirmation a nommée. Tout statut d'établissement pour l'équipe ; la direction, son seul
   * établissement actif. Refus : not_found (établissement, classe hors de lui ou de l'année), forbidden,
   * conflict { base: ["not_last" | "has_students" | "has_teachers" | "has_assignments"] }.
   */
  async call({ actor, schoolPublicId, classroomPublicId }: Input): Promise<Result<Classroom>> {
    const { classrooms, schools, auditLog, policy, transaction, clock } = this.#deps
    const school = await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed
    const classroom = await classrooms.findByPublicId({ publicId: classroomPublicId })
    if (!isInCurrentYear(classroom, school, clock)) return failure("not_found")
    if (!(await this.#isLast(classroom))) return failure("conflict", { base: ["not_last"] })

    return transaction.call(async (): Promise<Result<Classroom>> => {
      const deleted = await classrooms.deleteIfUnused({ id: classroom.id })
      if (!deleted.ok) return deleted

      await auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: clock.now(),
        subjectType: "School",
        subjectId: school.id,
        metadata: { change: "classroom_removed", classroom_public_id: classroom.publicId, name: classroom.name },
      })
      return success(classroom)
    })
  }

  async #isLast({ schoolId, schoolYear, levelId, seriesId, name }: Classroom): Promise<boolean> {
    const names = await this.#deps.classrooms.namesInLevel({ schoolId, schoolYear, levelId, seriesId })
    return ClassroomNumbering.last({ names }) === name
  }
}
