import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { JoinRequest } from "../entities/join-request.ts"
import { TeacherSchools } from "../entities/teacher-schools.ts"

/** Rejoindre un établissement : l'enseignant sans demande en attente, sous le plafond (ADR-0071 §4.1, 0094 §4.3). */
export class JoinSchoolWithCodePolicy {
  /**
   * pendingRequest : sa demande en attente, ou null. Une demande décidée n'empêche pas : l'appelant ne la passe pas.
   * schoolsCount : ses rattachements ; 0, l'écran d'attente ; 1 ou 2, un établissement de plus.
   */
  call(input: { actor: Actor | null; pendingRequest: JoinRequest | null; schoolsCount: number }): Result {
    if (!input.actor?.isTeacher || input.pendingRequest !== null) return failure("forbidden")
    if (input.schoolsCount >= TeacherSchools.MAX) return failure("forbidden", { base: ["schools_limit"] })
    return success()
  }
}
