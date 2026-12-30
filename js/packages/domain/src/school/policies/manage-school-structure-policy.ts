import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { School } from "../entities/school.ts"

const ACTIVE = "active"

/** Les classes et le lien d'un établissement : l'équipe partout, la direction de gestion sur son seul établissement actif (ADR-0071 §4.1). */
export class ManageSchoolStructurePolicy {
  call({ actor, school }: { actor: Actor | null; school: Pick<School, "id" | "status"> | null }): Result {
    if (actor === null || school === null) return failure("forbidden")
    if (actor.isTeam) return success()
    if (actor.isSchoolManagement && actor.schoolId === school.id && school.status === ACTIVE) return success()
    return failure("forbidden")
  }
}
