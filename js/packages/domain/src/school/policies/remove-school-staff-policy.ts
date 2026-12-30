import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { School } from "../entities/school.ts"
import type { Staff } from "../entities/staff.ts"

const TEAM_ROLES: readonly string[] = ["admin", "field"]

/**
 * Retirer une direction (ADR-0077 §4.3) : l'équipe admin ou field partout ; une autre direction de gestion du même
 * établissement actif, arrivée depuis 7 jours au moins, jamais elle-même.
 */
export class RemoveSchoolStaffPolicy {
  /**
   * actorStaff : le rattachement de l'acteur s'il est direction (null sinon) ; school : l'établissement de la cible.
   * Une cible d'un autre établissement est introuvable (not_found), comme en ADR-0071.
   */
  call(input: {
    actor: Actor | null
    school: Pick<School, "isActive"> | null
    target: Pick<Staff, "schoolId" | "userId">
    actorStaff: Staff | null
    now: Date
  }): Result {
    const { actor, school, target, actorStaff, now } = input
    if (actor?.isTeam && TEAM_ROLES.includes(actor.teamRole ?? "")) return success()
    if (!actor?.isSchoolAdmin || !actorStaff || actorStaff.isArchived) return failure("forbidden")
    if (target.schoolId !== actor.schoolId) return failure("not_found")
    if (!actor.isSchoolManagement) return failure("forbidden")
    if (!school?.isActive || target.userId === actor.userId || actorStaff.isNewcomer(now)) return failure("forbidden")
    return success()
  }
}
