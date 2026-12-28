import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { School } from "../entities/school.ts"

const ACTIVE = "active"

/** Retirer et réintégrer un enseignant : la direction de cet établissement actif, jamais l'équipe (ADR-0071 §4.1). */
export class ManageSchoolTeachersPolicy {
  call({ actor, school }: { actor: Actor | null; school: Pick<School, "id" | "status"> | null }): Result {
    const allowed = actor?.isSchoolManagement && school && actor.schoolId === school.id && school.status === ACTIVE
    return allowed ? success() : failure("forbidden")
  }
}
